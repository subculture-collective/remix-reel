# Operations

The public site runs on the production server from a checkout of `main` at `/srv/apps/remix-reel`.
The owner authorized it, including automatic listing of new entries, on
December 15, 2026.

| What | Where |
| --- | --- |
| Compose project | `remix-reel`; `scripts/compose.sh` adds `deploy/compose.public.yml` because `runtime/public` exists |
| Networks | internal `10.254.90.0/24`; only `web` joins the shared `projects` network, as `remix-reel-web` |
| Credentials | `runtime/secrets/` (owner role for `operator`, read-only role for `core`) |
| Edge | `deploy/remix-reel.Caddyfile`, installed in the production server's Caddy `sites/`; Cloudflare sends `*.subcult.tv` there |
| Job | `remix-reel-update.timer`, hourly, runs `scripts/update.sh` |
| Repository access | HTTPS with the GitHub login already configured for git on the production server (the organization does not allow deploy keys) |

## The hourly job

`scripts/update.sh` pulls `main`. When the revision has changed it builds the web
image, backs up the database, runs migrations and replaces the containers. If
they do not become healthy it restores the previous web image. Then it syncs the
open contest and any new films. Once a day it also backs up the database and
rechecks earlier years.

The job fails if any part fails. `homelab-job-metrics` reports it to Uptime Kuma,
which alerts after six hours without a success.

```sh
systemctl list-timers remix-reel-update.timer
journalctl -u remix-reel-update.service -n 50
sudo systemctl start remix-reel-update.service   # run it now
```

"Not shown" lines in the log are entries the site skips, with the reason.

## Remove a film

Add it to `holds.json` with a reason and merge. The next run withdraws it. To
withdraw it at once, run the job by hand after the merge.

## Roll back

Revert the commit on `main`; the next run deploys the revert. For the web image
alone: `docker tag remix-reel-web:previous remix-reel-web:local` and
`scripts/compose.sh up -d web`. A core downgrade after a migration needs the
database dump from before it.

To take the site offline, remove its `import` line from the Caddyfile and reload
Caddy, then `sudo systemctl disable --now remix-reel-update.timer` and
`scripts/compose.sh stop`.

## Backups

`runtime/backups/` keeps 14 days of database dumps with the matching `state.json`.
The dumps stay on the production server. Everything in them can be rebuilt with `setup.sh` and
`sync.py`, except the dates and notes of past reviews.
