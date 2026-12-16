#!/bin/sh
# Create this deployment's private files once, then migrate its own database and
# register the collection as streaming only. Safe to rerun.
set -eu
cd "$(dirname "$0")/.."
umask 022
mkdir -p runtime/data runtime/inputs
mkdir -p -m 700 runtime/secrets
if [ ! -e runtime/secrets/database-password ]; then
  openssl rand -hex 24 > runtime/secrets/database-password
  printf 'postgres://arkhiv:%s@db:5432/arkhiv?sslmode=disable\n' "$(cat runtime/secrets/database-password)" > runtime/secrets/database-url
fi
[ -e runtime/data/films.json ] || echo '{"updated":"","films":{}}' > runtime/data/films.json
compose() { docker compose --env-file deploy/archive-core.env -f deploy/compose.yml "$@"; }
compose up -d --wait db
compose run --rm -T operator migrate
compose run --rm -T operator collection --collection public-domain-film-contest --policy source_stream
