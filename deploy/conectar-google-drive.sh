#!/usr/bin/env bash
# Conecta o Google Drive para receber a cópia diária do backup.
#   bash deploy/conectar-google-drive.sh
# Passo a passo completo no README (seção "Backup no Google Drive").
set -euo pipefail
if ! command -v rclone >/dev/null; then
  echo "Instalando o rclone..."
  curl -fsSL https://rclone.org/install.sh | bash >/dev/null
fi
echo
echo "1) No seu computador (PowerShell), rode:   rclone authorize \"drive\""
echo "   Entre na sua conta Google e autorize."
echo "2) O PowerShell mostra um texto que começa com {\"access_token\"..."
echo "   Copie esse texto inteiro (de { até }) e cole aqui embaixo."
echo
read -r -p "Cole aqui e aperte Enter: " TOKEN
TOKEN=${TOKEN%\~}
case "$TOKEN" in
  \{*access_token*\}) ;;
  *) echo "✗ Isso não parece o texto do rclone. Rode de novo."; exit 1 ;;
esac
rclone config delete gdrive >/dev/null 2>&1 || true
rclone config create gdrive drive scope drive token "$TOKEN" --non-interactive >/dev/null
rclone mkdir gdrive:Mozzagenda-backups
echo "✓ Google Drive conectado. Pasta: Mozzagenda-backups"
echo "  Teste agora com: bash deploy/backup.sh"
