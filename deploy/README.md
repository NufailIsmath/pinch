# Hosting Pinch on EC2

One EC2 instance running, in Docker:

```
internet ──443──> nginx (HTTPS, rate limits, load balancer)
                    ├──> api  × 2     stateless copies
                    └──> worker       deal hunter + Meta/WhatsApp webhooks
                              └──> Postgres + PostGIS (no internet access)
```

This balances load across copies on one machine and restarts any that crash. It is not high availability: if the instance goes down, so does Pinch.

## 1. Create the instance

- **AMI:** Ubuntu Server 24.04 LTS, **64-bit x86**. The PostGIS image has no ARM build, so don't pick a Graviton (`t4g`) type.
- **Type:** `t3.small` (2 GB) to start. **Disk:** 30 GB gp3, encrypted.
- **Security group, inbound:** 80 and 443 from anywhere, 22 from **your IP only**. Nothing else.
- **Metadata:** set *IMDSv2 required* with hop limit 1, so containers can't read the instance's credentials.
- **Elastic IP:** allocate one and attach it, so the address survives restarts.

## 2. Point a domain at it

Add a DNS `A` record, for example `api.yourdomain.com`, to the Elastic IP. HTTPS needs a domain name.

## 3. Install

```bash
ssh ubuntu@<elastic-ip>
git clone https://github.com/nufailismath/pinch.git     # private repo: use a read-only deploy key or token
cd pinch && git checkout feature/pinch-mvp
sudo ./deploy/setup-ec2.sh      # Docker, security updates, swap, SSH keys only
exit
```

Log in again, then:

```bash
cd pinch/deploy
./deploy.sh        # first run creates .env
nano .env          # DOMAIN, LETSENCRYPT_EMAIL, API keys
./deploy.sh        # builds, gets the certificate, starts everything
curl https://api.yourdomain.com/health
```

`deploy.sh` generates the database password and the signing secrets into `.env`. Copy that file to a password manager: without `TOKEN_SECRET`, stored Facebook tokens can't be read.

## 4. Point everything at it

- **App:** build with `EXPO_PUBLIC_API_URL=https://api.yourdomain.com`.
- **WhatsApp webhook:** `https://api.yourdomain.com/v1/whatsapp/webhook`
- **Facebook webhook:** `https://api.yourdomain.com/v1/social/webhook`
- **Facebook OAuth redirect:** `https://api.yourdomain.com/v1/social/callback`

## Day to day

| Task | Command (in `deploy/`) |
|---|---|
| Update to the latest code | `git pull && ./deploy.sh` (a few seconds of downtime) |
| Logs | `docker compose logs -f api worker nginx` |
| Status | `docker compose ps` |
| More API copies | set `API_REPLICAS` in `.env`, then `./deploy.sh` |
| Back up the database | `./backup.sh` |
| Restore | `gunzip -c backups/<file>.sql.gz \| docker compose exec -T db psql -U pinch pinch` |

`setup-ec2.sh` schedules a nightly backup at 02:15. It stays on the same machine unless you set `BACKUP_S3` in `.env` (needs the AWS CLI and an instance role that can write to the bucket).

Certificates renew by themselves.

## Reported deals

A deal reported by three different people is hidden until you decide. With `ADMIN_TOKEN` from `.env`:

```bash
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://api.yourdomain.com/v1/admin/reports
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" https://api.yourdomain.com/v1/admin/offers/<id>/hide      # or /restore
```

Your App Store and Meta listings can use `/privacy`, `/terms` and `/support`. Set `SUPPORT_EMAIL` first, and have the wording checked.

## What protects it

- HTTPS only (TLS 1.2+, HSTS), and requests for any other host name are dropped.
- Only nginx is reachable from outside. The database is on a network with no internet route.
- Rate limits per visitor: 10 requests a second in general, 20 a minute for the AI assistant and sign-in.
- The API runs as a non-root user with a read-only filesystem and no Linux capabilities.
- Access logs leave out query strings, so shoppers' coordinates aren't recorded.

## Things to know

- **In front of CloudFront or an AWS load balancer,** nginx would see their address for everyone, so rate limits and vote counting would be wrong. Configure nginx's `real_ip` for their ranges first.
- **Rate limits inside the app** (votes, WhatsApp messages) are counted per copy.
- **Growing past one instance:** move Postgres to Amazon RDS (it supports PostGIS), run the `api` containers on several instances behind an ALB, and keep exactly one `worker`.
