# 2026-12-29 — photos could only be marked one form at a time

Ask: how to mark an image personal or nsfw, then shortcuts and multi-select taken from VG's gallery.

| # | item | state |
|---|---|---|
| 1 | One-key marking, undo, Ctrl/Shift/long-press selection | **done, pushed** — `5f85398` |
| 2 | Arrow-key cursor over the grid | **done, pushed** — `48ffa02` |
| 3 | `parse5` crash (`npm audit fix`, lockfile only) | **done, pushed** — `bc3ca19` |
| 4 | Dependabot alerts 1–6 | **done** — dismissed on GitHub as `not_used` (no commit) |
| 5 | Drag-a-box selection; screenshots of the new bar | **proposed** — offered, not picked |
| 6 | SvelteKit 3 upgrade | **proposed** — the only fix for the dismissed kit and `cookie` alerts |

## 1. There were no shortcuts, and "private" is not a hiding tag

Tags were set in the edit form or the `select` bar. The hiding tags differ by collection
(`collections.ts`). The operator ruled a `private` tag **not needed**.

## 2. What came over from VG's gallery

Ctrl-click, Shift-click, Ctrl+A, long-press, and one change applying to the whole selection
(`references/GalleryClient.tsx`, `ImageCard.tsx` in the site repo). Letters are the first letter of each
hiding tag (`src/lib/photos/markLogic.ts`). How it behaves is in `docs/STATE.md`.

## 3. The bar at the top broke the long press

The selection bar appeared above the grid and moved every thumbnail when a selection started, and a
long press ended with nothing selected. It now sits at the bottom. The arrow cursor first did nothing
because a scroll container, not `body`, holds focus on load. Both showed only in a real browser.

## 4. The alerts did not match `npm audit`

The high `parse5` crash was in `npm audit` and not in Dependabot's six. `npm audit` still reports the
KaTeX, SvelteKit and `cookie` items; dismissing on GitHub does not change that. Reopen an alert if the
site gains a server or remote functions, or turns on KaTeX `trust`.

## Open

- **Never verified:** the operator's real library, a real phone, the live deploy. Checks were Chromium
  against a mocked photo service, with a throwaway script that was not committed.
- One run under load ~70 showed 4 thumbnails where 2 were expected; four reruns showed 2. Cause assumed
  to be timing, not proven.
- `npm run check` shows 3 errors in `src/lib/markdown/shared/custom-tags.mjs`, a file not touched here.

## Resume here

No row is queued; rows 5 and 6 wait for the operator. Tree on `main`, last code commit `bc3ca19`, nothing
running in the background. Push from the workstation with
`git -c credential.helper='!gh auth git-credential' push https://github.com/cwcorella-git/cwcorella-git.github.io.git main:main`
(the SSH deploy key is refused).
