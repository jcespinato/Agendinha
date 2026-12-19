#!/usr/bin/env bash
# Troca (ou cria) a senha de uma conta do /admin sem mostrar a senha na tela.
# Uso, dentro da pasta do repositório na VPS:  bash deploy/senha-admin.sh
set -euo pipefail
cd "$(dirname "$0")/.."
read -rp "E-mail da conta do admin: " AEMAIL
read -rp "Seu nome: " ANOME
read -rsp "Nova senha (10+ caracteres): " ASENHA; echo
read -rsp "Repita a nova senha: " ASENHA2; echo
if [ "$ASENHA" != "$ASENHA2" ]; then echo "As senhas não são iguais. Nada foi trocado."; exit 1; fi
docker compose -f docker-compose.yml -f docker-compose.prod.yml run --rm \
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 -e ADMIN_NEW_PASSWORD="$ASENHA" \
  migrate pnpm -s admin:create "$AEMAIL" "$ANOME"
