# Remix Reel

Consumer of the Arkhiv engine (`subculture-collective/arkhiv`). This repository owns
the frontend, the archive.org sync and the deployment files.

- Required gate: `make verify`. Browser playback is a separate check.
- The engine is pinned in `deploy/archive-core.env` and `deploy/core-release.json`,
  the viewer package in `deploy/viewer-release.json`. Upgrade through a reviewed change.
- Films stream from archive.org. Never download, proxy or rehost video.
- Never expose the `uploader` field or raw source responses to the browser.
- The owner authorized the public site and automatic listing on 2026-12-15. `main` deploys
  itself within the hour (docs/operations.md), so merge only what is ready to be live.
- Awards come only from archive.org's announcements, named in `awards.json`.
- Do not put email addresses in HTML; Cloudflare rewrites them.
- `runtime/` holds secrets, sync state and generated data. It stays out of Git.
  `state.json` mirrors what the engine accepted; keep it with the database.
- The site is independent: do not use the contest's artwork or the Internet
  Archive's logo, and keep the notice that says so.

## Branding

The brand pack is `studio/brands/remix-reel/` in `subcult-tv` (private). Change the
mark, year colors or share card there first, then copy `product/favicon-16.svg`
(as `favicon.svg`), `product/favicon.ico`, `product/icon-180.png` (as
`apple-touch-icon.png`) and `social/og.png` (as `card.png`) into `web/public/`.
The rings in `web/src/rings/` are copies of `product/rings/`.
Raise their `?v=` in `web/index.html`, because Cloudflare and social sites keep old copies.
A new contest year needs a color in the pack and a `[data-year]` rule in
`web/src/styles.css`. Colors go on the page, never over a film's frames.

`web/src/Footer.tsx` holds the SUBCULT, support and social links. Ask for support
once, at the end of a list, link to the Internet Archive’s donation page and to Patreon, and say
where each gift goes. Do not ask on error pages.
