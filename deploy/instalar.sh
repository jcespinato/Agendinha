#!/usr/bin/env bash
# Instala a Mozzagenda numa VPS Ubuntu/Debian limpa, com HTTPS automático.
# Uso (como root ou com sudo), dentro da pasta do repositório:
#   sudo bash deploy/instalar.sh
# Pode rodar de novo sem medo: reaproveita o .env existente e só atualiza.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "$(id -u)" -ne 0 ]; then
  echo "Rode com sudo: sudo bash deploy/instalar.sh"; exit 1
fi

# 1. Docker
if ! command -v docker >/dev/null 2>&1; then
  echo "→ Instalando Docker..."
  curl -fsSL https://get.docker.com | sh
fi

# 2. .env (só na primeira vez)
if [ ! -f .env ]; then
  echo "→ Configuração inicial"
  read -rp "Domínio (ex.: mozzagenda.com.br): " DOMAIN
  read -rp "WhatsApp comercial com DDI e DDD (ex.: 5511999998888, pode deixar vazio): " WHATS
  gen() { openssl rand -hex 24; }
  cp .env.example .env
  set_env() { sed -i "s|^$1=.*|$1=$2|" .env; grep -q "^$1=" .env || echo "$1=$2" >> .env; }
  set_env DOMAIN "$DOMAIN"
  set_env APP_URL "https://$DOMAIN"
  set_env POSTGRES_PASSWORD "$(gen)"
  set_env APP_DB_PASSWORD "$(gen)"
  set_env ADMIN_PASSWORD ""
  set_env SEED_PASSWORD "$(gen)"
  set_env CONTACT_WHATSAPP "$WHATS"
  set_env SIGNUP_OPEN false
  chmod 600 .env
  echo "✓ .env criado com senhas aleatórias (fica só nesta máquina)."
  NOVO=1
else
  NOVO=0
fi

# 3. Firewall: só SSH, HTTP e HTTPS
# A porta do SSH vem da configuração do servidor (a HostGator usa 22022, não 22),
# para o firewall nunca trancar o acesso.
if command -v ufw >/dev/null 2>&1; then
  SSH_PORTS=$(sshd -T 2>/dev/null | awk '/^port /{print $2}')
  for P in ${SSH_PORTS:-22}; do ufw allow "$P/tcp" >/dev/null; done
  ufw allow 80/tcp >/dev/null; ufw allow 443 >/dev/null
  ufw --force enable >/dev/null
fi

# 4. Sobe tudo (migrações rodam sozinhas no serviço migrate)
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"
echo "→ Construindo e subindo (a primeira vez leva alguns minutos)..."
$COMPOSE up -d --build

# 5. Conta de dono da plataforma (acessa /admin)
if [ "$NOVO" = 1 ]; then
  echo "→ Crie a sua conta de acesso ao /admin"
  read -rp "Seu e-mail: " AEMAIL
  read -rp "Seu nome: " ANOME
  read -rsp "Senha (10+ caracteres): " ASENHA; echo
  $COMPOSE run --rm -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 -e ADMIN_NEW_PASSWORD="$ASENHA" migrate pnpm -s admin:create "$AEMAIL" "$ANOME"
fi

DOMAIN_ATUAL=$(grep '^DOMAIN=' .env | cut -d= -f2)
echo
echo "✓ Pronto: https://$DOMAIN_ATUAL  (admin em https://$DOMAIN_ATUAL/admin)"
echo "  O certificado HTTPS sai sozinho assim que o DNS apontar para este servidor."
