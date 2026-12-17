#!/usr/bin/env bash
# Backup do banco, guarda os últimos 14 dias em /var/backups/agendinha.
# Agende no cron (sudo crontab -e):
#   0 3 * * * bash /caminho/agendinha/deploy/backup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DEST=/var/backups/agendinha
mkdir -p "$DEST"
USER_DB=$(grep '^POSTGRES_USER=' .env | cut -d= -f2)
NAME_DB=$(grep '^POSTGRES_DB=' .env | cut -d= -f2)
docker compose exec -T db pg_dump -U "${USER_DB:-agendinha_owner}" -Fc "${NAME_DB:-agendinha}" > "$DEST/agendinha-$(date +%F).dump"
find "$DEST" -name 'agendinha-*.dump' -mtime +14 -delete
echo "✓ Backup em $DEST"
