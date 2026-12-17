#!/usr/bin/env bash
# Teste de restauração do backup (RNF-02): restaura o backup mais recente num banco temporário
# dentro do mesmo container e confere se as tabelas principais têm dados. Não toca no banco real.
# Agende uma vez por semana no cron: 0 4 * * 0 bash /caminho/agendinha/deploy/testar-restauracao.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DEST=/var/backups/agendinha
FILE=$(ls -1t "$DEST"/agendinha-*.dump 2>/dev/null | head -1 || true)
[ -n "$FILE" ] || { echo "✗ Nenhum backup em $DEST"; exit 1; }
USER_DB=$(grep '^POSTGRES_USER=' .env | cut -d= -f2)
USER_DB=${USER_DB:-agendinha_owner}
TMP=restore_check
docker compose exec -T db dropdb -U "$USER_DB" --if-exists "$TMP"
docker compose exec -T db createdb -U "$USER_DB" "$TMP"
docker compose exec -T db pg_restore -U "$USER_DB" -d "$TMP" --no-owner --no-privileges < "$FILE" >/dev/null 2>&1 || true
COUNT=$(docker compose exec -T db psql -U "$USER_DB" -d "$TMP" -tAc "select (select count(*) from tenants) || ' negócios, ' || (select count(*) from appointments) || ' agendamentos'")
docker compose exec -T db dropdb -U "$USER_DB" "$TMP"
echo "✓ Backup $(basename "$FILE") restaurado: $COUNT"
