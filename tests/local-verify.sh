#!/usr/bin/env bash
# ============================================================================
# tests/local-verify.sh
#
# Spins up a throwaway Postgres in a temp directory, applies the migrations
# from supabase/migrations/, then runs the RLS assertions in tests/sql/.
# Nothing outside the temp directory is touched and the cluster is destroyed
# on exit.
#
# Requires: initdb / pg_ctl / psql on PATH (Homebrew postgresql@17 is fine).
# Usage:    ./tests/local-verify.sh
# ============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PGTESTPORT:-55432}"
WORKDIR="$(mktemp -d "${TMPDIR:-/tmp}/garmin-rls.XXXXXX")"
PGDATA="$WORKDIR/data"
DBNAME="rlscheck"

cleanup() {
  pg_ctl -D "$PGDATA" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORKDIR"
}
trap cleanup EXIT

echo "== initdb =="
initdb -D "$PGDATA" -U postgres --auth=trust >/dev/null

echo "== start postgres on port $PORT =="
pg_ctl -D "$PGDATA" \
  -o "-p $PORT -k $WORKDIR -c listen_addresses=''" \
  -l "$WORKDIR/postgres.log" start >/dev/null
export PGHOST="$WORKDIR" PGPORT="$PORT" PGUSER=postgres

createdb "$DBNAME"

run_quiet() { psql -d "$DBNAME" -q -v ON_ERROR_STOP=1 "$@"; }
run()       { psql -d "$DBNAME"    -v ON_ERROR_STOP=1 "$@"; }

echo "== stubs (auth schema, auth.uid(), roles) =="
run_quiet -f "$REPO_ROOT/tests/sql/00_local_stubs.sql"

echo "== migrations =="
for f in "$REPO_ROOT"/supabase/migrations/*.sql; do
  echo "   $(basename "$f")"
  run_quiet -f "$f"
done

# Wrap the seed payload in dollar quoting so its apostrophes need no escaping.
PAYLOAD_FILE="$WORKDIR/payload.sql"
{
  echo "create table public._seed_payload (payload jsonb not null);"
  echo "grant select on public._seed_payload to authenticated;"
  printf 'insert into public._seed_payload (payload) values (\n$json$'
  cat "$REPO_ROOT/data/seed.json"
  printf '$json$::jsonb);\n'
} > "$PAYLOAD_FILE"

echo "== rls assertions =="
run -v payload_file="$PAYLOAD_FILE" -f "$REPO_ROOT/tests/sql/10_rls_assertions.sql"

echo ""
echo "done."
