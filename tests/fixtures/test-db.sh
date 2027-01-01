#!/usr/bin/env bash
# Run browser and API tests on a fresh PostgreSQL cluster. Requires pg_config,
# the PostgreSQL server binaries and PostgREST on PATH.
set -euo pipefail
export PATH="$(pg_config --bindir):$PATH"
cache=${XDG_CACHE_HOME:-$HOME/.cache}
mkdir -p "$cache"
store=$(mktemp -d "$cache/catalog.XXXXXXXX")
export PGHOST="$store" PGPORT=54816 PGDATABASE=postgres PGUSER="$(id -un)"
export NEWSLETTER_TEST_DB_URL=http://127.0.0.1:3102
export NEWSLETTER_TEST_DB_KEY=local-test-key
cleanup() {
  if [[ -n ${gateway:-} ]]; then kill "$gateway" 2>/dev/null || true; fi
  if [[ -n ${rest:-} ]]; then kill "$rest" 2>/dev/null || true; fi
  pg_ctl -D "$store/pg" -m fast stop >/dev/null || true
  rm -rf "$store"
}
trap cleanup EXIT
initdb --auth=trust --encoding=UTF8 --no-locale -D "$store/pg" >/dev/null
pg_ctl -D "$store/pg" -l "$store/postgres.log" -o "-h '' -k $store" start
psql -X -v ON_ERROR_STOP=1 -c 'create role anon; create role authenticated; create role service_role bypassrls;'
for file in supabase/migrations/*.sql; do
  psql -X -q -v ON_ERROR_STOP=1 -f "$file"
done
PGRST_DB_URI="postgresql:///postgres?host=$store&port=$PGPORT" \
PGRST_DB_ANON_ROLE=service_role PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=3186 \
  postgrest &
rest=$!
node tests/fixtures/postgrest.mjs &
gateway=$!
curl --retry 8 --retry-connrefused --retry-delay 1 -fsS \
  -H "apikey: $NEWSLETTER_TEST_DB_KEY" "$NEWSLETTER_TEST_DB_URL/rest/v1/subscribers?limit=0" >/dev/null
# Never run against a service that already owned either loopback port.
kill -0 "$rest" "$gateway"
npm test -- "$@"
