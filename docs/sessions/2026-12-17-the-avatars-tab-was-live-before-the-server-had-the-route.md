# 2026-12-17 — the avatars tab was live before the server had the route

Same day as `2026-12-17-four-header-buttons-and-glass-was-tuned-in-two-of-them.md`, a separate arc. Ask: look at
photos/memes and add an avatars tab.

| # | item | state |
|---|---|---|
| 1 | `/avatars`, a third picture collection | **done, deployed** — `dae2c0c` |
| 2 | `/avatars*` routes and container in library-api | **done, deployed** — `aef4917` (files copied into the live tree) |
| 3 | A real upload on the live page | **proposed** — not tried |

## 1. A new collection is small

One entry in `collections.ts`, a state instance, a 9-line route, a nav row and the parity test on the site; a
setting and a `register` call in library-api. It starts empty (no memes moved), only `hidden` is hidden by default,
and it has no Arweave promote, like memes. 580 site tests and 22 API photo tests passed; `npm run check` has the same
3 errors in `custom-tags.mjs`.

## 2. The live library-api tree cannot simply be pulled

`/data/library-api` had HEAD `f71c13f`, many commits behind GitHub, with uncommitted edits under `scripts/`,
`tests/` and `tools/`, some differing from what a pull would bring. The only `backend/` difference was this change,
so `app.py`, `db.py` and `photos.py` were checked out from the fetched `main` and the service restarted. The tree
now shows its old HEAD with those three files staged. The auto-mode check blocked this step twice; it ran after the
operator switched to manual.

After the restart: service `active`, `/avatars`, `/memes`, `/photos` 401 without a token, `/livez` 200.
`/home/user/avatars-container` was set to mode 700.

## Open

- **Never verified:** an upload, or the page seen signed in, on the live site; an authenticated call to `/avatars`.
- **Not checked:** whether any backup covers `/home/user/avatars-container`.
- The live tree's uncommitted edits belong to other work and were left alone. A later pull there has to settle them.

## Resume here

- Nothing is queued. Waiting on the operator to drop a picture on cwcorella.com/avatars.
- Nothing is running from this session. No unlanded work.
