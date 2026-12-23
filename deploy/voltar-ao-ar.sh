#!/usr/bin/env bash
# Coloca a Mozzagenda de volta no ar numa VPS nova, com os dados do backup.
#   sudo bash deploy/voltar-ao-ar.sh /root/mozzagenda-backup
# A pasta é a que o deploy/backup.sh gera (/var/backups/agendinha): usa o agendinha-*.dump e o
# env-*.txt mais recentes. Só roda se o banco estiver vazio, para nunca apagar dados de uma VPS em uso.
set -euo pipefail
cd "$(dirname "$0")/.."

ORIGEM=${1:-}
[ -n "$ORIGEM" ] && [ -d "$ORIGEM" ] || { echo "Uso: sudo bash deploy/voltar-ao-ar.sh /caminho/da/pasta-do-backup"; exit 1; }
DUMP=$(ls -1 "$ORIGEM"/agendinha-*.dump 2>/dev/null | sort | tail -1 || true)
ENVF=$(ls -1 "$ORIGEM"/env-*.txt 2>/dev/null | sort | tail -1 || true)
[ -s "$DUMP" ] || { echo "✗ Não achei um agendinha-*.dump com dados em $ORIGEM"; exit 1; }
[ "$(head -c 5 "$DUMP")" = PGDMP ] || { echo "✗ $DUMP não é um backup válido (arquivo cortado?)"; exit 1; }

if [ "${PULAR_INSTALACAO:-0}" != 1 ] && [ "$(id -u)" -ne 0 ]; then
  echo "Rode com sudo: sudo bash deploy/voltar-ao-ar.sh $ORIGEM"; exit 1
fi

# 1. Configuração antiga (domínio, senhas do banco e WhatsApp)
if [ ! -f .env ]; then
  [ -s "$ENVF" ] || { echo "✗ Não achei o env-*.txt em $ORIGEM. Sem ele, rode antes: sudo bash deploy/instalar.sh"; exit 1; }
  install -m 600 "$ENVF" .env
  echo "✓ Configuração recuperada de $(basename "$ENVF")"
fi
ler() { grep "^$1=" .env | tail -1 | cut -d= -f2- || true; }
USER_DB=$(ler POSTGRES_USER); USER_DB=${USER_DB:-agendinha_owner}
NAME_DB=$(ler POSTGRES_DB); NAME_DB=${NAME_DB:-agendinha}

# 2. Docker (o instalar.sh também faz isso, mas o banco precisa subir antes do site)
if ! command -v docker >/dev/null 2>&1; then
  echo "→ Instalando Docker..."
  curl -fsSL https://get.docker.com | sh
fi

# 3. Banco sozinho, com espera até aceitar conexões
docker compose up -d --wait db
sql() { docker compose exec -T db psql -U "$USER_DB" -d "$NAME_DB" -v ON_ERROR_STOP=1 -tAc "$1"; }
if [ "$(sql "select to_regclass('public.tenants') is not null")" = t ] && [ "$(sql 'select count(*) from tenants')" != 0 ]; then
  echo "✗ Este banco já tem negócios cadastrados. Parei para não apagar nada."
  exit 1
fi

# 4. Restaura num banco limpo. O papel da aplicação é dono do schema da fila, então precisa existir antes.
APP_USER=$(ler APP_DB_USER); APP_USER=${APP_USER:-agendinha_app}
[ "$(sql "select count(*) from pg_roles where rolname = '$APP_USER'")" != 0 ] ||
  sql "create role \"$APP_USER\" login nosuperuser nobypassrls nocreatedb nocreaterole" >/dev/null
docker compose stop web worker >/dev/null 2>&1 || true
docker compose exec -T db dropdb -U "$USER_DB" --force "$NAME_DB"
docker compose exec -T db createdb -U "$USER_DB" "$NAME_DB"
echo "→ Restaurando $(basename "$DUMP")..."
docker compose exec -T db pg_restore -U "$USER_DB" -d "$NAME_DB" --exit-on-error < "$DUMP"
echo "✓ Dados de volta: $(sql "select (select count(*) from tenants) || ' negócios, ' || (select count(*) from customers) || ' clientes, ' || (select count(*) from appointments) || ' agendamentos'")"

# 5. Sobe o sistema inteiro (migrações novas rodam sozinhas por cima dos dados)
if [ "${PULAR_INSTALACAO:-0}" = 1 ]; then exit 0; fi
bash deploy/instalar.sh
