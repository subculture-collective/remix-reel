# Remix Reel

Watch the short films entered in the Internet Archive's
[2027 Public Domain Film Contest](https://blog.archive.org/2026/11/10/2027-public-domain-film-contest/),
with links to the older works each one was made from.

Every film appears as a strip of its own frames; pick a frame to start there, or
play all the films in a row. This is an independent showcase, not run or
endorsed by the Internet Archive. Films stream from archive.org and are never
copied.

**Status:** private preview. No public site has been approved or deployed.

## How it works

Contest entries are archive.org items tagged `remix contest 2027`.
`scripts/sync.py` finds them, imports each item's metadata into the pinned
[Arkhiv engine](https://github.com/subculture-collective/arkhiv), and reviews one
MP4 per film for streaming. The engine decides which films are listed and
resolves their video addresses. Display facts it does not carry (runtime,
frames, license, linked sources) go to `runtime/data/films.json`.

A film leaves the site when archive.org removes it, when its maker removes the
contest tag, or when it is added to `holds.json`:

```json
{"archive-org-identifier": "reason"}
```

archive.org's metadata includes uploaders' email addresses. The engine database
keeps them as part of the original record. `films.json` must never contain them,
and a test checks that.

## Run it

Requirements: Docker with Compose, Python 3.10+, Node.js 24 and pnpm 10.33.0.

```sh
scripts/setup.sh
python3 scripts/sync.py --notes "who authorized this, and when"
docker compose --env-file deploy/archive-core.env -f deploy/compose.yml up -d --build --wait
```

The site is on <http://127.0.0.1:5190> (`WEB_PORT` changes it). Rerun `sync.py` to
pick up new, changed and withdrawn entries; a run with nothing new changes
nothing. For frontend work, `pnpm --dir web dev` uses the running stack's API.

`make verify` runs every check.

## Before a public launch

Public access is a separate owner decision. It needs:

- `sync.py --public`, which approves every synced film for the public engine, and
  `ARKHIV_PUBLIC=1` for the `core` service;
- a decision on whether new entries appear automatically. `--public` lists every
  tagged upload that is not in `holds.json`, and anyone can use the tag;
- a read-only database role for `core`, as in `chicago-labor-archive`;
- a schedule for `sync.py`, a domain, backups and a deploy profile.

## License

GPL-3.0-only, like the engine and viewer package. The films, their frames and
their notes belong to their makers. League Gothic and Libre Franklin are under
the SIL Open Font License.
