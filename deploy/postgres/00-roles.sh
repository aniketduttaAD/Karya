#!/usr/bin/env bash
# Runs once, on an empty data directory.
set -euo pipefail
s="${SECRETS_DIR:-/run/secrets}"

psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname postgres \
  -v owner="$(cat "$s/db_owner_password")" \
  -v app="$(cat "$s/db_app_password")" \
  -v auth="$(cat "$s/db_auth_password")" \
  -v admin="$(cat "$s/db_admin_password")" <<'SQL'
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
