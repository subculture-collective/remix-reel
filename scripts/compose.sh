#!/bin/sh
# docker compose for this checkout; adds the public settings where setup was run with --public.
set -eu
cd "$(dirname "$0")/.."
[ ! -e runtime/public ] || set -- -f deploy/compose.public.yml "$@"
exec docker compose --env-file deploy/archive-core.env -f deploy/compose.yml "$@"
