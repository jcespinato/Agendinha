#!/usr/bin/env bash
# Backup diário da Mozzagenda: banco inteiro (as fotos ficam dentro do banco) + uma cópia do .env.
# Guarda 14 dias em /var/backups/agendinha e, se o Google Drive estiver conectado
# (deploy/conectar-google-drive.sh), manda a cópia para lá e guarda 30 dias.
# O deploy/ativar-backup.sh agenda este script para todo dia às 3h.
set -euo pipefail
cd "$(dirname "$0")/.."
DEST=/var/backups/agendinha
DRIVE_DIR=${BACKUP_DRIVE_DIR:-Mozzagenda-backups}
mkdir -p "$DEST"
chmod 700 "$DEST"
USER_DB=$(grep '^POSTGRES_USER=' .env | cut -d= -f2 || true)
NAME_DB=$(grep '^POSTGRES_DB=' .env | cut -d= -f2 || true)
FILE="$DEST/agendinha-$(date +%F).dump"
docker compose exec -T db pg_dump -U "${USER_DB:-agendinha_owner}" -Fc "${NAME_DB:-agendinha}" > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
# As senhas do .env ficam só na VPS (não vão para o Drive).
install -m 600 .env "$DEST/env-$(date +%F).txt"
find "$DEST" -name 'agendinha-*.dump' -mtime +14 -delete
find "$DEST" -name 'env-*.txt' -mtime +14 -delete
echo "✓ Backup na VPS: $FILE ($(du -h "$FILE" | cut -f1))"

if command -v rclone >/dev/null && rclone listremotes 2>/dev/null | grep -qx 'gdrive:'; then
  rclone copy "$FILE" "gdrive:$DRIVE_DIR" --quiet
  rclone delete "gdrive:$DRIVE_DIR" --min-age 30d --include 'agendinha-*.dump' --quiet || true
  echo "✓ Cópia no Google Drive: pasta $DRIVE_DIR"
fi
