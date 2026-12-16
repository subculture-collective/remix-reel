# Remix Reel

Watch the short films entered in the Internet Archive's public domain film
contests since 2023, with links to the older works each one was made from:
<https://remix-reel.subcult.tv>.

Every film appears as a strip of its own frames; pick a frame to start there, or
play a list of films in a row. The open contest is listed in a random order, new on
each page load, until its winners are announced. Search covers titles, makers, notes and source
films. This is an independent showcase, not run or endorsed by the Internet
Archive. Films stream from archive.org and are never copied.

## How it works

Entries in the open contest are archive.org items tagged `remix contest 2027`.
Earlier years are the collections archive.org made for them, such as
`2026-public-domain-day-film-contest`; it has none for 2021 or 2022.
`scripts/sync.py` finds the entries, imports each item's metadata into the pinned
[Arkhiv engine](https://github.com/subculture-collective/arkhiv), and reviews one
MP4 per film for streaming. The engine resolves every video address and refuses
films that are not approved. The list, frames, runtimes, licenses and linked
sources come from `runtime/data/films.json`, which the sync writes from what the
engine accepted, together with a sitemap and link-preview tags for each film.

`awards.json` holds each year's winners and finalists, copied from the
announcement it names. No announcement was found for 2023.

A film leaves the site when archive.org removes it, when it leaves its contest's
tag or collection, or when it is added to `holds.json`:

```json
{"archive-org-identifier": "reason"}
```

New entries are listed automatically, and anyone can use the tag, so `holds.json`
is the way to remove spam.

archive.org's metadata includes uploaders' email addresses. The engine database
keeps them as part of the original record. `films.json` must never contain the
uploader field, and a test checks that.

For the next contest, change `OPEN` and `PAST` in `scripts/sync.py` and the years,
rules link, deadline and introduction in `web/src/`.

## Run it

Requirements: Docker with Compose, Python 3.10+, Node.js 24 and pnpm 10.33.0.

```sh
scripts/setup.sh
python3 scripts/sync.py --notes "who authorized this, and when"
scripts/compose.sh up -d --build --wait
```

The site is on <http://127.0.0.1:5190> (`WEB_PORT` changes it). The first sync reads
about 530 items from archive.org, one a second. Later runs check the open
contest and new films; `--full` rechecks every year. For frontend work,
`pnpm --dir web dev` uses the running stack's API.

`make verify` runs every check. [docs/operations.md](docs/operations.md) covers the
public deployment.

## License

GPL-3.0-only, like the engine and viewer package. The films, their frames and
their notes belong to their makers. League Gothic and Libre Franklin are under
the SIL Open Font License.

`web/public/card.png` shows frames from five entries that carry a CC0 or Public
Domain Mark license: `the_cameramen`, `hoffmanns-honeymoon-1`,
`teresita-navidad-remix-contest-2027`, `the-archive-boogie` and `king-in-yellow`.
