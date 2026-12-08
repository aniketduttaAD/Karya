#!/usr/bin/env bash
# Runs all migrations and safety tests in a throwaway database.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres ./run_tests.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
db="erp_schema_test_$$"
createdb "$db"
trap 'dropdb --if-exists "$db"' EXIT
# deploy/postgres creates this as superuser in the real database
psql -d "$db" -v ON_ERROR_STOP=1 -q -c 'create extension if not exists vector; create extension if not exists pg_trgm'
for f in "$here"/../migrations/*.sql "$here"/test_invariants.sql "$here"/test_relay.sql; do
  psql -d "$db" -v ON_ERROR_STOP=1 -q -f "$f"
done
