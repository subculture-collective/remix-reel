#!/bin/sh
# Hourly job of the public deployment: deploy main when it has moved, then sync
# contest entries. Once a day it also backs up the database and rechecks earlier years.
set -eu
cd "$(dirname "$0")/.."
notes="Listed automatically: the owner authorized public listing of contest entries on 2026-12-15"

backup() {
  umask 077
  name="runtime/backups/remix-reel-$(date -u +%Y%m%dT%H%M%SZ)"
  scripts/compose.sh exec -T db pg_dump -U arkhiv -Fc arkhiv > "$name.partial"
  mv "$name.partial" "$name.dump"
  [ ! -e runtime/state.json ] || cp runtime/state.json "$name.state.json"
  find runtime/backups -type f -mtime +14 -delete
  umask 022
}

deploy() {
  revision=$(git rev-parse HEAD)
  if [ "$revision" = "$(cat runtime/deployed 2>/dev/null)" ]; then return; fi
  ! docker image inspect remix-reel-web:local >/dev/null 2>&1 || docker tag remix-reel-web:local remix-reel-web:previous
  scripts/compose.sh build --quiet --build-arg "REVISION=$revision" web
  backup
  scripts/compose.sh run --rm -T operator migrate
  if ! scripts/compose.sh up -d --wait db core web; then
    echo "revision $revision did not become healthy; restoring the previous web image" >&2
    docker tag remix-reel-web:previous remix-reel-web:local
    scripts/compose.sh up -d --wait web
    return 1
  fi
  echo "$revision" > runtime/deployed
  echo "deployed $revision"
}

# A separate process, because `set -e` does not apply inside `deploy || ...`.
if [ "${1:-}" = deploy ]; then deploy; exit; fi

# The sync still runs when a deploy fails, so new entries keep arriving.
status=0
git pull --quiet --ff-only || status=1
scripts/update.sh deploy || status=1
if [ -z "$(find runtime/last-full -mmin -1380 2>/dev/null)" ]; then
  backup
  python3 scripts/sync.py --public --full --notes "$notes" && touch runtime/last-full || status=1
else
  python3 scripts/sync.py --public --notes "$notes" || status=1
fi
exit $status
