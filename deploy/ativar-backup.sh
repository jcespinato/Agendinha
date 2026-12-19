#!/usr/bin/env bash
# Liga o backup automático: todo dia às 3h (backup.sh) e todo domingo às 4h um teste de
# restauração (testar-restauracao.sh). Faz o primeiro backup na hora.
#   bash deploy/ativar-backup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DIR=$(pwd)
LOG=/var/log/agendinha-backup.log
( crontab -l 2>/dev/null | grep -v 'agendinha.*deploy/\(backup\|testar-restauracao\)\.sh' || true
  echo "0 3 * * * bash $DIR/deploy/backup.sh >> $LOG 2>&1"
  echo "0 4 * * 0 bash $DIR/deploy/testar-restauracao.sh >> $LOG 2>&1"
) | crontab -
echo "✓ Backup agendado: todo dia às 3h (horário da VPS). Registro em $LOG"
bash "$DIR/deploy/backup.sh"
