#!/bin/sh
set -eu
umask 077
: > /tmp/userlist.txt
for role in app auth admin; do
  printf '"erp_%s" "%s"\n' "$role" "$(cat /run/secrets/db_${role}_password)" >> /tmp/userlist.txt
done
exec pgbouncer /etc/pgbouncer/pgbouncer.ini
