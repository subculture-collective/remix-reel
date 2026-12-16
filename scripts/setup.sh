#!/bin/sh
# Create this deployment's private files once, then migrate its own database and
# register the collection as streaming only. Safe to rerun.
# --public marks this checkout as the public deployment.
set -eu
cd "$(dirname "$0")/.."
umask 022
mkdir -p runtime/data runtime/inputs
mkdir -p runtime/secrets runtime/backups
chmod 700 runtime/secrets runtime/backups
[ "${1:-}" != --public ] || touch runtime/public
secret() { # name, database user, URL file
  [ -e "runtime/secrets/$1" ] && return
  openssl rand -hex 24 > "runtime/secrets/$1"
  printf 'postgres://%s:%s@db:5432/arkhiv?sslmode=disable\n' "$2" "$(cat "runtime/secrets/$1")" > "runtime/secrets/$3"
}
secret database-password arkhiv database-url
secret reader-password remix_reel_reader reader-database-url
scripts/compose.sh up -d --wait db
{ printf "\\\\set password '%s'\n" "$(cat runtime/secrets/reader-password)"; cat deploy/public-role.sql; } |
  scripts/compose.sh exec -T db psql -q -v ON_ERROR_STOP=1 -U arkhiv -d arkhiv
scripts/compose.sh run --rm -T operator migrate
scripts/compose.sh run --rm -T operator collection --collection public-domain-film-contest --policy source_stream
