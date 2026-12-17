# 2026-12-13 — the asset index's public-looking fields already carried private verdicts

The operator asked what it would take to bring the asset index's features to `/resources`, then approved a plan:
a second tab for the 1,478 `asset-index` records. Unrelated to the journals work of the day before.
Plan: `~/.claude/plans/delightful-shimmying-blum-of-ddff5469-4c60-4c7f-bebc-5b2059743b43.md`.

| # | item | state |
|---|---|---|
| 1 | Public export with a field allowlist and a wording gate | **done** — `feac6ca` |
| 2 | Game-assets tab: search, filters, cards, details | **done, deployed** — `2d19fc8` |
| 3 | Compare (4) and the 58 families | **done, deployed** — `2d19fc8` |
| 4 | Own screenshots or renders for records without a picture (747) | **proposed** |
| 5 | Cost reads "Unknown" for prices like "USD 0.00 base" | **proposed** — same rule as `asset-index/desktop/labels.py` |
| 6 | Let individual withheld strings back (245) | **proposed** — `scripts/asset-text-allow.json`, entries `"<id>:<field>"` |
| 7 | Plan tab and review editing on the site | **parked** by the operator |

## 1. A field allowlist was not enough

Projects, status, priority, notes and review live in their own fields, so an allowlist drops them. But summaries,
features and "added value" also carried the operator's judgement ("excluded from the current shortlist", "check ...
for style fit", "compare with ..."). The export withholds any string matching the wording gate
(`scripts/lib/public-assets.mjs`) and keeps the record. 245 strings are withheld; some are harmless sellers' "our".
The gate is pattern matching and can miss things. The operator saw the counts, three examples per reason and six
sample records, and chose to publish as is; the gate gained the "comparison note" patterns before that.

## 2. What the operator ruled

Facts, added value, built-in alternative and family membership are public. Project fit and names, shortlist/exclude,
priority, notes, how far an item was checked and family test plans are private. Pictures: link the store image,
replaced by a screenshot at `static/resources/shots/<id>.webp` when one exists. Family "decisions" in
`tool-map.json` turned out to be test plans, not verdicts.

## 3. `position: fixed` inside the glass panel is not the screen

The panel's `backdrop-filter` contains fixed children, so the first detail overlay opened at the top of the panel
and was see-through. It is now a native `<dialog>` opened with `showModal()`.

## 4. Two false alarms while checking

A preview server left from an earlier run kept the port and served the old build. The first live check found no
cards because it ran as the deploy was still propagating; the retry loaded 60 cards, 24 store images, none broken.

## Open

- Verified: `npm test` (539) and build pass; 3 `svelte-check` errors in `custom-tags.mjs`, a file not touched.
  Filters, detail links, Back/Forward, compare and families ran in headless Chrome at phone and desktop width on the
  local build. On the live site only loading and images at phone width were checked. Not tried on a real phone.
- The plan's JumpRail was not used: cards load 60 at a time.
- `asset-index` edits reach the site only when the export is re-run.

## Later the same day: the rest of the desktop app moved over

| item | state |
|---|---|
| rights, support and family notes in the public export | **done** — `06813a1` |
| one-screen details, family notes, compare download | **done** — `eb19de9` |
| hide / restore when signed in (`static/resources/hidden.json`) | **done** — `e6e2d32` |
| signed-in view: project, state, priority, notes, plan | **done** — `cff24c4` (plan picks: asset-index `8ab91af`) |
| remove `desktop/` from asset-index | **waiting** on the operator |

- Most rights and support text in the catalogue is a placeholder ("verify the terms"), so only tens of records have a real line.
- Family notes are filtered sentence by sentence; other fields are still kept or dropped whole.
- The private half is sealed to the journal snapshot's public key in `static/docs/private/assets.bin`. A new content key
  regenerates that keypair; re-run the export afterwards.
- Checked in Chrome: 298 records at 1280x800 and 1920x1080 do not scroll signed out; 2 of the 200 longest scroll signed
  in. Hide/restore against mocked GitHub; the signed-in view with throwaway keys. **Not checked:** signed in with the
  real key, a real hide commit, a real phone.
- `npm run check`: 3 errors in `custom-tags.mjs`, untouched here.
- The last full run was `npm test`: 546 passed, and the build; the live site was then checked signed out on one record.
- The 7 records marked Excluded show publicly until the operator hides them. A hidden record's facts stay in the public
  data file.
- The desktop app's Compare export and Plan price total: the export moved, the total did not (no picks can be accepted
  in a read-only view).
- Pushes from this repo's `origin` fail (read-only deploy key); push over HTTPS with the `gh` credential helper.

## Resume here

Waiting: the operator tries the signed-in view on cwcorella.com/resources (game assets tab) and confirms the laptop has
no review edits (`~/.config/veritable-games/*/user-state.json`). Then remove `desktop/` and the application menu entry
from `asset-index`, update its CLAUDE.md and README, keep `scripts/check_assets.py`. The export command above now also
rewrites `static/docs/private/assets.bin`; commit it too.

Nothing on this tab is half done. Pull first (`main` moves on its own). To refresh the data:
`git -C ~/Projects/apps/asset-index pull`, then `node scripts/export-game-assets.mjs --confirm`, `npm test`, commit
`static/resources`, push.

Still pending from the other arc: the VG transcript paragraph run (user unit `transcript-paragraphs`, active,
600/14195 with about 23 h left when this was written; it does not survive a reboot). Last log line at
the second wrap-up: `800/14195 updated=799 single=1 skipped=0 hours_left=20.6`. When it has stopped, do the
last `/library` refresh: `~/Projects/library-api`,
`tools/sourcing/youtube/docs/sessions/2026-12-12-most-transcripts-had-no-paragraphs-and-the-old-split-dropped-quotes.md`,
"Resume here (2026-12-13)". No background task belongs to this Claude session.

## Third arc: the Opus review and what it turned up

An Opus agent reviewed `asset-index` for what was left. The desktop app never wrote to `data/`, so retiring it
removes no way of editing. The operator took all four proposals.

| item | state |
|---|---|
| Godot version, engine support, last activity, scope, renderer, description, creator link; search by creator | **done** `816233c` |
| Type filter: about 430 types grouped into 14 (`typeGroup` in `assetsLogic.ts`) | **done** `816233c` |
| Pictures: `asset-index/scripts/fill_images.py` filled 401 (GitHub and Godot Asset Store preview images) | **done**, asset-index `85d05a1` |
| `check_assets.py` checks licence states, export runs it first; `new_asset.py`; 11 licence values normalised | **done**, asset-index `85d05a1` |

Checked: 547 tests, build, `npm run check` (the 3 old errors). The 250 longest records: no scroll at 1280x800,
no sideways overflow on a 390 px window, no page errors. Not checked: the live site after this deploy, and
whether each new picture looks right (only that none is a shared placeholder).

Open: 346 records still have no picture (superhivemarket pages and records with no link among them).
**When removing `desktop/`, move `desktop/launchers/{voicebake,comic-viewer}.desktop` out first**: they belong to
other apps and are the only copies found.

The live `assets-index.json` carries the new `creator` field (checked at wrap-up, after the deploy). The live page
was not opened in a browser after this arc.

## Resume here (latest; replaces the block above)

Nothing is half done, and nothing unpushed. No background task belongs to this Claude session.

Waiting on the operator: try the signed-in view on cwcorella.com/resources (game assets tab) with the real key, and
confirm the laptop has no review edits (`~/.config/veritable-games/*/user-state.json`). Then, in `asset-index`:
move `desktop/launchers/{voicebake,comic-viewer}.desktop` out, remove `desktop/` and the menu entry, update
CLAUDE.md and README, keep `scripts/{check_assets,new_asset,fill_images}.py`.

Data refresh: `git -C ~/Projects/apps/asset-index pull`, `node scripts/export-game-assets.mjs --confirm`, `npm test`,
commit `static/resources` and `static/docs/private/assets.bin`, push.

VG transcript paragraph run (user unit `transcript-paragraphs`, not tied to this session, does not survive a reboot):
active at 1300/14195, `skipped=0`, about 24 h left. When it stops, do the last `/library` refresh in
`~/Projects/library-api`; steps under "Resume here (2026-12-13)" in
`tools/sourcing/youtube/docs/sessions/2026-12-12-most-transcripts-had-no-paragraphs-and-the-old-split-dropped-quotes.md`.

## Fourth arc: the web tab still lacked things the app had

Reading the app's source screen by screen found gaps the earlier review missed: no listing link or
creator on cards, no tags or families in details, a compare view whose fields did not line up, no way
to clear filters on a phone, Godot families headed "already in Blender". Fixed in `0a1161c`; signed-in
additions (priority sort, plan download, sealed evidence notes) were **not** seen in a browser.
Pictures: `61306c2`, `bd220d9` (259 from listing pages, 8 from local copies); 84 records have none.
No app or add-on was run for a screenshot.

## Resume here (latest; replaces the blocks above)

- Waiting on the operator: try the signed-in view, say whether anything is still missing, then retire
  the app (check the laptop's `~/.config/veritable-games/*/user-state.json`, move
  `desktop/launchers/{voicebake,comic-viewer}.desktop` out, delete `desktop/`, update asset-index docs).
- The transcript refresh in `library-api` still waits for `transcript-paragraphs` to finish.

## Fifth arc: editing and the app's layouts

After seeing captures of the desktop app (ops Media, `asset-index-app`), the operator chose editing of
review state, review note and plan picks, plus side filters, a master-detail families view and a plan
table. Edits are a layer in `static/docs/private/asset-edits.enc` (content key), written from the browser
(`src/lib/assetEdits.ts`); the catalogue in `asset-index` is not changed by them. Pick candidates come from
`asset-index/data/plan-rules.json`, copied from the app's table. Checked signed in with a throwaway key
and a mocked GitHub at 1280 and 390; a save with the real key and token has not happened.

## Resume here (latest; replaces the blocks above)

- **The desktop app stays.** Operator, 2026-12-13: "i dont think we've done enough to say it's safe to
  depreciate the app." Do not remove `asset-index/desktop/`; wait to be told.
- Waiting on the operator: try editing with the real key, say what is still missing.
- The transcript refresh in `library-api` still waits for `transcript-paragraphs` to finish.

## Sixth arc: an Opus review of the app against the web tab

It found data loss in the new save path (fixed, `0677603`) and gaps. Chosen and done: withheld text
sealed for the signed-in view, review state on cards, features in search, the comparison kept in
`localStorage`, and `commitFiles` now fast-forwards and retries instead of forcing (site-wide).

Not done, not chosen: no import of the app's `user-state.json` into the web edits; the web snapshot
changes only on export and deploy; `overlapGroup`, the capture date and `blenderBaseline` are not
exported; family-view labels and caveat; "reset state only"; per-row revert in the plan; hidden records
cannot be opened; an unsaved note is dropped on close without a warning.

## Resume here (latest; replaces the blocks above)

- The desktop app stays until the operator says otherwise.
- Waiting on the operator: try editing with the real key and token (never done).
- The transcript refresh in `library-api` still waits for `transcript-paragraphs` to finish.

## 7. Where the whole list stands (supersedes the tables above where they differ)

| # | item | state |
|---|---|---|
| 1 | Frontend gaps against the desktop app | **done** — `0a1161c` |
| 2 | Pictures (747 without → 84) | **done** — `61306c2`, `bd220d9`; asset-index `ba9c1e8`, `7f1adb8` |
| 3 | Captures of the desktop app for the operator (ops Media, `asset-index-app`) | **done** |
| 4 | Editing state, note and plan picks; side filters, family and plan layouts | **done** — `c3841e7`; asset-index `ff3889a` |
| 5 | Lost or overwritten edits found by the review | **done** — `0677603` |
| 6 | Full text signed in, state on cards, feature search, kept comparison, no force-push | **done** — `0d20ca5` |
| 7 | Retire `asset-index/desktop/` | **blocked** — operator does not yet consider it safe |
| 8 | Remaining review gaps (listed in the sixth arc) | **proposed** |
| 9 | Pictures for the last 84 (would need local projects run) | **proposed** |
| 10 | `library-api` refresh after the transcript run | **blocked** — on `transcript-paragraphs` |

The withheld-strings allow list (row 6 of the first table) no longer matters to the operator's own view,
which now gets them sealed; it still decides what visitors see. The plan tab and review editing, parked
in the first table, are built.

## Resume here (latest; replaces the blocks above)

- **Nothing is half-edited.** Both repos clean and pushed (`cwcorella-git.github.io` `0d20ca5` plus this
  doc; `asset-index` `ff3889a`). No server, Xvfb or agent of this session is left running.
- **Next:** wait for the operator's report from a real signed-in save (key and token, never exercised).
  If it says "not saved", start at `commitFiles` in `src/lib/admin/github.ts` (changed in `0d20ca5`,
  affects every admin save) and `src/lib/assetEdits.ts`.
- **Running since an earlier session:** user unit `transcript-paragraphs`, active, 2900/14195 at 21:07
  on 2026-12-13, about 22 h left; `journalctl --user -u transcript-paragraphs`. When it finishes, in
  `~/Projects/library-api`: `python3 -B scripts/refresh_youtube_bodies.py --allow-quotes
  /data/backups/youtube-transcripts-2026-12-12/repaired-ids.txt` (dry run), then `--confirm`, record the
  counts, commit. Full steps: `tools/sourcing/youtube/docs/sessions/2026-12-12-most-transcripts-had-no-paragraphs-and-the-old-split-dropped-quotes.md`.
- **Signed-in browser checks:** vite preview serves `.svelte-kit/output`, not `build/`, so test-key
  copies of `assets.bin` and `vg/private.enc` must be routed in Playwright, with `api.github.com` mocked.

## Open

- Never verified: a real save with the operator's key and token; the live page in a browser since
  `0d20ca5` (only the public JSON was fetched: 1482 records, 84 without a picture); a real phone;
  the pictures one by one by eye.
- Review marks in the desktop app and on the site are separate stores, with no import either way. The
  laptop's `~/.config/veritable-games/*/user-state.json` has not been checked.

## 8. Pictures were the slow part, not the page (2026-12-16)

Cards hotlinked full-size store images (0.3–1.5 MB each; Superhive and DigitalOcean send no cache header).
Fix: `scripts/make_thumbs.py` writes 480 px webp copies to `static/resources/thumbs/` (1,343 files, 19 MB, ~14 KB
average); the index carries `thumb`; `AssetImage` shows it on cards and falls back to the original on error or when
absent; details still use the original. `static/_headers` caches thumbs and shots for 30 days. First view of the card
grid measured at 76 thumbs, 0.88 MB. 47 pictures could not be fetched (27 Superhive, 5 itch, 4 DigitalOcean, 3 Gumroad,
7 youtube pages, 1 other); they keep the original. Re-run `python3 -I scripts/make_thumbs.py` later; it skips done ones.
Also in `e5ba6ab`: import of the app's `user-state.json` (Plan tab, shows counts before saving, merges over saved edits),
`legacyFamily` exported ("older family label"), per-job "back to catalog pick", unsaved notes kept while the page is open,
hidden records open from the hidden list with restore. Only 2 of the last 84 pictures were findable (`34c612d`
in asset-index): 74 are Godot addons with no listing link. Real signed-in save: crossed off by the operator.

## Resume here (latest)
Nothing running. Not verified: import with a real `user-state.json` (laptop's file never seen); live page after deploy.

## 9. Wrap-up (2026-12-17); replaces the "Resume here" blocks above

| # | item | state |
|---|---|---|
| 1 | Thumbnails for card pictures | **done**, `e5ba6ab`; 47 pictures still use the original |
| 2 | Import the app's edits, older family label, three editing fixes | **done**, `e5ba6ab` |
| 3 | Pictures for the last 84 | **done as far as found**: 2 (asset-index `34c612d`) |
| 4 | Transcript paragraph run | **done**: 14195/14195, updated 14186, single 9, skipped 0; unit inactive |
| 5 | Put the new paragraphs into the library | **next**, not started |
| 6 | Remove the desktop app | **blocked** on the operator saying it is safe |
| 7 | Retry the 47 thumbnails | **proposed** |

## Open
- Never verified: the live `/resources` page after the `e5ba6ab` deploy (thumbnails and the cache header); the import
  with a real `user-state.json`; the new buttons by hand in a browser (unit tests, type check and build only).
- The second thumbnail pass made none of the 47, so they may be permanent failures rather than throttling.
- The live-page image saving is from a local preview: 76 thumbnails, 0.88 MB on first view.

## Resume here
Row 5. In `~/Projects/library-api`:
`python3 -B scripts/refresh_youtube_bodies.py --allow-quotes /data/backups/youtube-transcripts-2026-12-12/repaired-ids.txt`
(dry run), then the same with `--confirm`; record the counts and commit. Steps and cautions:
`tools/sourcing/youtube/docs/sessions/2026-12-12-most-transcripts-had-no-paragraphs-and-the-old-split-dropped-quotes.md`.
Nothing is running in the background. Both repos were clean and pushed at this write.

## 10. Photo folder locked, library refreshed, live page checked (2026-12-17)

The operator found the `/photos` originals on the workstation as a plain, world-readable, unencrypted folder. That is
the design (`/photos` seals only on promote), but the word "container" suggested otherwise. Chosen: lock it, not encrypt.

| # | item | state |
|---|---|---|
| 1 | Lock `/home/user/photos-container` | **done**: mode 700; service on :8087 healthy. The three media folders are ignored in the server repo, commit `4efb1925` |
| 5 | New paragraphs into the library | **done**: rewrote 13,922; 480 left (words differ); 1,647 no file. library-api `c3004c8` |
| - | Live `/resources` after deploy | **checked**: thumbs 200, `max-age=2592000`; first view 32 thumbnails, 487 KB, no remote images |
| 7 | Retry the 47 thumbnails | **closed**: the same 47 failed. The run made 28 others that were missing |
| 6 | Remove the desktop app | **blocked** on the operator |

## Open
- `4efb1925` is committed but **not pushed**: the server repo is 10 commits ahead of GitHub, the other 9 from other
  work, including worldbuilding docs, which stay local by the operator's ruling.
- Not encryption: processes running as `user` or root, and anyone with the drive, can still read the photos.
- Not checked: signed-in `/photos` after the lock; a refreshed transcript viewed on /library or VG; the 480 skipped bodies.
- `library-api`: local branch `backup/sessions-index-2026-12-15` keeps a superseded unpushed commit (`9d147d5`).

## Resume here (2026-12-17, replaces the blocks above)
Nothing running. Nothing queued except the items under Open.

## 11. Wrap-up notes (2026-12-17); section 10's table and "Open" still stand

- The 28 extra thumbnails and section 10 are `672719c`, pushed; 562 tests passed and the site built before it.
  Why those 28 had been missing was not checked.
- A 503 seen right after the lock was a false alarm: the health check had been sent to the wrong port and got
  Coolify's error page. `library-api` answers on 8087.
- The library refresh backup is `library-bodies-youtube-before-final-refresh.tar.gz` (65,313 files), in
  `/data/backups/youtube-transcripts-2026-12-12/`.

## Resume here (latest)
No row is queued. Nothing is running in the background. Waiting on the operator: a signed-in look at `/photos`,
and saying when the desktop app may be removed. Unpushed: server repo `/home/user` `main` (`4efb1925` plus nine
earlier commits, some of them worldbuilding, which stay local). This repo's `main` is pushed.
