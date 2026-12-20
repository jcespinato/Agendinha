#!/usr/bin/env bash
# Liga o WhatsApp oficial (API da Meta) no .env, sem precisar abrir editor.
#   bash deploy/configurar-whatsapp.sh
# A tela é limpa no fim das perguntas, para o token não ficar à vista. Passo a passo: docs/WHATSAPP-OFICIAL.md
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "✗ Não achei o .env. Rode dentro da pasta agendinha."; exit 1; }

# Grava CHAVE=valor no .env (troca a linha se já existir).
set_env() {
  local key=$1 val=$2
  grep -v "^${key}=" .env > .env.tmp || true
  printf '%s=%s\n' "$key" "$val" >> .env.tmp
  cat .env.tmp > .env && rm -f .env.tmp
}
ask() { local v; read -r -p "$1: " v; v=${v%\~}; echo "${v//[[:space:]]/}"; }
# Mostra o que foi colado (para conferir); a tela é limpa depois das perguntas.
ask_secret() { local v; read -r -p "$1: " v; v=${v%\~}; echo "${v//[[:space:]]/}"; }

echo "WhatsApp oficial: cole cada valor e aperte Enter."
echo
TOKEN=$(ask_secret "1) Token permanente do usuário do sistema")
[ ${#TOKEN} -gt 50 ] || { echo "✗ Token curto demais. Copie de novo o token inteiro."; exit 1; }
SECRET=$(ask_secret "2) Chave secreta do app (Configurações do app → Básico)")
[ ${#SECRET} -ge 20 ] || { echo "✗ Chave secreta curta demais. Confira e rode de novo."; exit 1; }
PHONE_ID=$(ask "3) Identificação do número de telefone")
WABA_ID=$(ask "4) Identificação da conta do WhatsApp Business")
[[ $PHONE_ID =~ ^[0-9]{6,}$ && $WABA_ID =~ ^[0-9]{6,}$ ]] || { echo "✗ As identificações têm só números. Confira e rode de novo."; exit 1; }
read -r -p "5) Número que aparece para o cliente, ex.: (27) 99628-6349: " DISPLAY
DISPLAY=${DISPLAY%\~}
clear

VERIFY=$(grep '^WHATSAPP_CLOUD_VERIFY_TOKEN=' .env | cut -d= -f2- || true)
[ -n "$VERIFY" ] || VERIFY=$(openssl rand -hex 16)

set_env WHATSAPP_PROVIDER cloud
set_env WHATSAPP_CLOUD_TOKEN "$TOKEN"
set_env WHATSAPP_CLOUD_APP_SECRET "$SECRET"
set_env WHATSAPP_CLOUD_PHONE_ID "$PHONE_ID"
set_env WHATSAPP_CLOUD_WABA_ID "$WABA_ID"
set_env WHATSAPP_CLOUD_DISPLAY_NUMBER "$DISPLAY"
set_env WHATSAPP_CLOUD_VERIFY_TOKEN "$VERIFY"
chmod 600 .env
echo "✓ WhatsApp gravado no .env."

DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2- || true)
echo
echo "Reiniciando o sistema com o WhatsApp ligado..."
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d >/dev/null
echo "Cadastrando os modelos de mensagem na Meta..."
docker compose -f docker-compose.yml -f docker-compose.prod.yml run --rm -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 migrate pnpm -s whatsapp:modelos || echo "⚠ Não deu para cadastrar os modelos agora. Rode de novo este script depois."
echo
echo "Agora, no app da Meta → WhatsApp → Configuração → Webhook:"
echo "  URL de callback:  https://${DOMAIN:-SEU-DOMINIO}/api/v1/webhooks/meta"
echo "  Verificar token:  $VERIFY"
echo "Clique em Verificar e salvar e assine o campo messages."
