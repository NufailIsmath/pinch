#!/usr/bin/env bash
# Dump the database to deploy/backups (keeps 14 days). Set BACKUP_S3=s3://bucket/path to copy off the box.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p backups
BACKUP_S3=${BACKUP_S3:-$(grep -E "^BACKUP_S3=" .env 2>/dev/null | tail -1 | cut -d= -f2- || true)}
file=backups/pinch-$(date +%F-%H%M).sql.gz
docker compose exec -T db pg_dump -U pinch --clean --if-exists pinch | gzip > "$file.part"
mv "$file.part" "$file"
find backups -name 'pinch-*.sql.gz' -mtime +14 -delete
if [ -n "${BACKUP_S3:-}" ]; then aws s3 cp "$file" "$BACKUP_S3/"; fi
echo "$file"
