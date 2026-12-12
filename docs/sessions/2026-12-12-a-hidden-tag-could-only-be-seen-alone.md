# 2026-12-12 — A hidden tag could only be seen alone, and the token arrived after the page asked for it

Photos and memes filtering: the operator wanted to tag photos `hidden`, `personal` or `selfie`, keep them off the
timeline by default, and switch them back on. The operator does the tagging; this was the machinery. Earlier photo
history: [`2026-11-29-the-sdk-that-could-pay-for-permanence-could-not-live-on-the-site.md`](2026-11-29-the-sdk-that-could-pay-for-permanence-could-not-live-on-the-site.md).

| # | item | state |
|---|---|---|
| 1 | Hidden tags: photos `hidden` `personal` `selfie` `nsfw`, memes `hidden` `personal` | **done, deployed** — `79de09b` |
| 2 | "show …" switch per hidden tag in the filters panel, never persisted | **done, deployed** — `79de09b` |
| 3 | Bulk tagging (`select` mode, add/remove, shift-click range) | **done, deployed** — `79de09b` |
| 4 | Admin-state load order (library token before `active`) | **done, deployed** — `79de09b` |
| 5 | "update sealed index" for promoted photos edited since | **done, deployed, button never clicked** — `4531077` |
| 6 | Bulk set people / album | **proposed** — offered, not picked |

## 1. Hidden-by-default already existed, and only half worked

`Collection.hiddenByDefault` was built on 2026-11-30 and `nsfw` added on 2026-12-01, while the spec and `STATE.md`
still said unbuilt or empty. The only way to see a hidden tag was to include it, which shows *only* those photos. The
switches remove a tag from the hidden list instead, so the photos mix back in. A photo with two hidden tags needs both.
Year, people, album and tag counts are computed from what is visible; the hidden tags keep their full count so they
can still be searched. This hides from view. It is not access control: the pages were already admin-only.

## 2. A browser run found a bug that predates the change

With a raw content key, `restoreFromSession` set `_active` and then awaited `importRawKey` before reading the library
token. Pages start loading when `active` flips, so a reload of `/photos` said "No library token set" with one saved.
Fix: read the PAT and token first (`src/lib/admin/state.svelte.ts`).

## 3. Tags on a promoted photo never reached the sealed index

Promotion writes the capsule record once. `src/lib/photos/resync.ts` rewrites the records of already-indexed photos
(tags, text, dates; a changed year moves shards), commits only changed shards plus the manifest, keeps `ar`, `sizes`
and `added`, uploads nothing to Arweave, and writes nothing if any shard cannot be read. Images are untouched.

## Operator's calls (2026-12-12)

- In the 2095 view, hidden-tag photos **stay behind the switches**: promoting them is allowed, and anyone can then
  switch them on.
- Memes keep `hidden` and `personal` only; `nsfw` memes stay visible.

## Open

- **Verified:** 516 tests pass, 1 skipped. A phone-sized Chrome run against the real library-api on throwaway data
  covered upload, bulk add, hiding, both switches, reload, and hiding from the lightbox. It was run again after item 5.
- **Never verified:** "update sealed index" in a browser (unit tests only, against a fake repo); bulk remove;
  shift-click; `/memes`; the operator's real photos; the live site by eye.
- Retrying a failed bulk edit and very large selections (hundreds of saves, three at a time) are untried.
- `npm run check` reports 3 errors in `src/lib/markdown/shared/custom-tags.mjs`, from `63a7158` (not this session).
- The browser script was in the session scratchpad and is not in the repo.

## Resume here

No row is in progress. **Next step is the operator's:** tag real photos, try "update sealed index" on one retagged
promoted photo, and say what is awkward. Row 6 only if asked.

- `main` is at `4531077` plus this doc; both feature deploys succeeded. Nothing is running in the background.
- Plain `git push` fails here (deploy key denied). Push with
  `git -c credential.helper='!gh auth git-credential' push https://github.com/cwcorella-git/cwcorella-git.github.io.git main`.
  Pushing by URL leaves `origin/main` stale, so `git status` reports "ahead" when it is not; compare with `git ls-remote`.
- Other sessions push to this repo (`6928880`, journals comparison). Pull before pushing.
