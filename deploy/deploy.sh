#!/usr/bin/env bash
# Build and start (or update) Pinch. Safe to run again after `git pull`.
#   SELF_SIGNED=1 ./deploy.sh   skips Let's Encrypt, for trying it on your own machine
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  cp .env.example .env
  chmod 600 .env
  echo "Created deploy/.env. Set DOMAIN, LETSENCRYPT_EMAIL and your API keys, then run this again."
  exit 1
fi
chmod 600 .env

get() { grep -E "^$1=" .env | tail -1 | cut -d= -f2-; }
for name in POSTGRES_PASSWORD AUTH_SECRET TOKEN_SECRET ADMIN_TOKEN; do
  if [ -z "$(get $name)" ]; then
    value=$(openssl rand -hex 32)
    if grep -qE "^$name=" .env; then sed -i "s|^$name=.*|$name=$value|" .env; else echo "$name=$value" >> .env; fi
  fi
done

DOMAIN=$(get DOMAIN)
EMAIL=$(get LETSENCRYPT_EMAIL)
[ -n "$DOMAIN" ] && [ "$DOMAIN" != "api.example.com" ] || { echo "Set DOMAIN in deploy/.env"; exit 1; }

docker compose build api
docker compose up -d db api worker

live=/etc/letsencrypt/live/$DOMAIN
in_certs() { docker compose run --rm --no-deps --entrypoint /bin/sh certbot -c "$1"; }

# nginx needs some certificate to start, so make a temporary one the first time.
if ! in_certs "test -f $live/fullchain.pem"; then
  in_certs "mkdir -p $live && openssl req -x509 -nodes -newkey rsa:2048 -days 2 -subj /CN=$DOMAIN \
    -keyout $live/privkey.pem -out $live/fullchain.pem 2>/dev/null && touch $live/.temporary"
fi
docker compose up -d nginx

if [ "${SELF_SIGNED:-0}" != 1 ] && in_certs "test -f $live/.temporary"; then
  [ -n "$EMAIL" ] || { echo "Set LETSENCRYPT_EMAIL in deploy/.env"; exit 1; }
  # Keep the temporary certificate aside until the real one is issued.
  in_certs "mv $live /etc/letsencrypt/temporary-$DOMAIN"
  if ! docker compose run --rm --no-deps --entrypoint certbot certbot certonly --webroot -w /var/www/certbot \
      -d "$DOMAIN" --email "$EMAIL" --agree-tos --no-eff-email --non-interactive; then
    in_certs "mkdir -p /etc/letsencrypt/live && mv /etc/letsencrypt/temporary-$DOMAIN $live"
    echo "Could not get a certificate. Check that $DOMAIN points here and ports 80 and 443 are open."
    exit 1
  fi
  in_certs "rm -rf /etc/letsencrypt/temporary-$DOMAIN"
  docker compose exec nginx nginx -s reload
fi

docker compose up -d
# Recreated so every copy runs the new code, and a changed nginx config takes effect.
docker compose up -d --force-recreate --no-deps api worker nginx
docker compose ps
echo "Pinch is at https://$DOMAIN/health"
