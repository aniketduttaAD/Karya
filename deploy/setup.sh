#!/usr/bin/env bash
# Creates .env, backup.env and secrets. Never overwrites an existing file.
set -euo pipefail
cd "$(dirname "$0")"

mkdir -p secrets
chmod 700 secrets
rand() { openssl rand -hex 32; }
put() { [ -f "secrets/$1" ] || printf '%s' "$2" > "secrets/$1"; chmod 444 "secrets/$1"; }

for n in db_super_password db_owner_password db_app_password db_auth_password db_admin_password valkey_password app_key; do
  put "$n" "$(rand)"
done
put s3_config "{\"identities\":[{\"name\":\"erp\",\"credentials\":[{\"accessKey\":\"erp\",\"secretKey\":\"$(rand)\"}],\"actions\":[\"Admin\",\"Read\",\"Write\",\"List\"]}]}"
put smtp_password ""
put ai_api_key ""

[ -f .env ] || cp .env.example .env
if [ ! -f backup.env ]; then
  sed "s/__GENERATED__/$(rand)/" backup.env.example > backup.env
  chmod 600 backup.env
fi

echo "Done. Edit .env, put the SMTP password in secrets/smtp_password and the model key in secrets/ai_api_key"
echo "(chmod u+w them first). Copy secrets/ and backup.env somewhere safe and offline."
