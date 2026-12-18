#!/usr/bin/env bash
# Atualiza a Mozzagenda na VPS para a última versão do GitHub.
#   sudo bash deploy/atualizar.sh
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker image prune -f >/dev/null
echo "✓ Atualizado."
