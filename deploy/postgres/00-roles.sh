#!/usr/bin/env bash
# Runs once, on an empty data directory.
set -euo pipefail
s="${SECRETS_DIR:-/run/secrets}"
# DB_<ROLE>_PASSWORD (Railway variables) wins over the compose secret file.
pw() { local var="DB_${1^^}_PASSWORD"; if [ -n "${!var:-}" ]; then printf %s "${!var}"; else cat "$s/db_${1}_password"; fi; }

psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname postgres \
  -v owner="$(pw owner)" \
  -v app="$(pw app)" \
  -v auth="$(pw auth)" \
  -v admin="$(pw admin)" <<'SQL'
create role erp_owner login password :'owner' nosuperuser nocreatedb nocreaterole nobypassrls;
create role erp_app   login password :'app'   nosuperuser nocreatedb nocreaterole nobypassrls;
create role erp_auth  login password :'auth'  nosuperuser nocreatedb nocreaterole nobypassrls;
create role erp_admin login password :'admin' nosuperuser nocreatedb nocreaterole nobypassrls;

alter role erp_app   set statement_timeout = '5s';
alter role erp_auth  set statement_timeout = '5s';
alter role erp_admin set statement_timeout = '30s';
alter role erp_app   set idle_in_transaction_session_timeout = '30s';

create database erp owner erp_owner;
revoke all on database erp from public;
grant connect on database erp to erp_owner, erp_app, erp_auth, erp_admin;
\connect erp
alter schema public owner to erp_owner;
create extension if not exists vector;
create extension if not exists pg_trgm;
SQL
