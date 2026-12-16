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
