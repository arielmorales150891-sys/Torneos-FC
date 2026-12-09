#!/usr/bin/env bash
# Aplica las migraciones en un Postgres temporal que imita Supabase y corre tests/sql/acceso.sql.
# Requiere los binarios de PostgreSQL (initdb, pg_ctl) y pgcrypto.
set -euo pipefail
# initdb no corre como root: se relanza como el usuario postgres.
if [ "$(id -u)" = 0 ]; then exec runuser -u postgres -- bash "$0" "$@"; fi
raiz="$(cd "$(dirname "$0")/../.." && pwd)"
bin="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
tmp="$(mktemp -d)"
cleanup() { "$bin/pg_ctl" -D "$tmp/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT

"$bin/initdb" -D "$tmp/data" -U postgres --auth=trust >/dev/null
"$bin/pg_ctl" -D "$tmp/data" -o "-k $tmp -c listen_addresses='' -c wal_level=logical" -l "$tmp/log" -w start >/dev/null

run() { psql -X -q -v ON_ERROR_STOP=1 -h "$tmp" -U postgres -d postgres "$@"; }
run -f "$raiz/tests/sql/stub_supabase.sql"
for f in "$raiz"/supabase/migrations/*.sql; do run -f "$f"; done
for t in acceso inscripciones; do
  run -t -A -f "$raiz/tests/sql/$t.sql" | grep -E '^OK|FALLA' || { echo "Faltó el mensaje final de $t.sql"; exit 1; }
done
