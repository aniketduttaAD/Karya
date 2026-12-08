#!/usr/bin/env bash
# Creates the repository once, then one backup a day: full on Sunday, differential otherwise.
set -uo pipefail

until pgbackrest --stanza=erp stanza-create; do sleep 30; done
until pgbackrest --stanza=erp check; do sleep 30; done
pgbackrest --stanza=erp info | grep -q "full backup" || pgbackrest --stanza=erp --type=full backup

last=""
while true; do
  today="$(date -u +%F)"
  if [ "$(date -u +%-H)" -eq "${BACKUP_HOUR_UTC:-20}" ] && [ "$last" != "$today" ]; then
    type=diff
    [ "$(date -u +%u)" -eq 7 ] && type=full
    if pgbackrest --stanza=erp --type="$type" backup; then
      last="$today"
    else
      echo "BACKUP FAILED $(date -u)" >&2
    fi
  fi
  sleep 300
done
