# 2026-11-29 — The SDK that could pay for permanence could not live on the site

A new arc, separate from the clouds and lighting work in
[`2026-11-28-the-shrubs-were-lit-by-a-ground-sampled-before-it-existed.md`](2026-11-28-the-shrubs-were-lit-by-a-ground-sampled-before-it-existed.md)
(that doc's owed-by-eye items are still owed). Started as "another personal page: preserve my pictures the way I
preserve journals", became a photo capsule: a private container fed by drag and drop, a timeline with filters, and a
promote step that seals a photo and puts it on Arweave. Design authority and the long account:
`docs/superpowers/specs/2026-11-28-photo-capsule.md` (the spec carries its own "Built" and "NOT verified" sections).

| # | item | state |
|---|---|---|
| 1 | Investigate the capsule system, draft the spec (metadata, tags, text, timeline) | **done** — `66ccd1b` `c722eb8` `5c616ae` |
| 2 | Local library tool (`scripts/photos/photos.mjs`: scan, timeline, find, set; sidecar JSON, date precedence) | **done on synthetic data only** — `9ae4bdb` |
| 3 | Local promote CLI (`scripts/photos/promote.mjs`: seal, upload, sealed year-sharded index, sync, verify) | **done, Turbo path never run** — `feea09f` |
| 4 | `/photos` viewer (timeline, tri-state tag filters, lightbox, original download) | **done, synthetic data** — `29404f7` |
| 5 | Private photo container (library-api `/photos*`) + drag-and-drop, queue, in-page editing, trash, infinite scroll | **done, deployed to the live service** — site `6aad76e`, library-api `7f3d90f`. Never tried with a real photo on the live site |
| 6 | Promote button in the lightbox (seal in the browser, upload via the service, commit thumb and index) | **done, NOT deployed server-side** — site `b53b989`, library-api `b619f37` |
| 7 | Deploy Arweave upload on the workstation (SDK install, wallet, funding, env, restart) | **proposed** — needs the operator; steps in library-api `CLAUDE.md` § Arweave upload |
| 8 | Real photos through the whole path; HEIC/RAW; a real Arweave upload and gateway fetch | **proposed** — nothing has ever been uploaded to Arweave |
| 9 | Undated uploads: the file's modified time becomes the last-resort date, labelled | **done** — `e630d24` |
| 10 | Tag suggestions in the search box; `/memes` tab as a parity twin of `/photos` (one module, `collections.ts`, `parity.test.ts`) | **done, not seen in a browser** — site `66f90f2`, library-api `92fa3ec` (local, NOT pushed or deployed) |
| 10 | Lightbox showed two scrollbars: lock page scroll while it is open | **done, NOT seen on a screen** — `52a5f7a` |

## 1. The storage answer moved three times, and each move was the operator's, not a default

The spec began with display copies in the repo (git keeps everything: 2,500 photos per GB). Told "i have about 25gb",
display copies went to Arweave too. Told "nothing goes to the repo. it goes to the container. full quality copy",
the design became a private container that exists *before* Arweave, with promotion as the deliberate act. A static
site has no place for that, so it needed a service. Three options were put to the operator (browser storage, a desktop
folder, the workstation service) and they chose the service. That **extends the `/library` exception** ("no server")
to photos. It is recorded in the site `CLAUDE.md` as a second acknowledged exception, with the same containment:
admin-gated, public site unaffected, the page says so when the service is down or not updated.

## 2. The price in my head was wrong by a third; the live API said $44.88/GiB

The spec carried "$21-33 per GiB" from web searches whose own sources disagreed and were partly marketing. Running the
Node tool's `price` against Turbo's real endpoint (a throwaway wallet, read-only, no upload) gave **13,390,345,263,646
winc = $44.88 per GiB**. A 5 MB photo with its viewing copy is about $0.24; all 25 GB would be about $1,100. The panel now
quotes the live price before anything is uploaded. Curation is a budget question, not just taste.

## 3. The obvious dependency was the wrong one to ship to a public site

The first promote design uploaded from the browser with `@ardrive/turbo-sdk`. Installing it took `npm audit` from 6 to
30 findings (3 critical, 8 high), all through the Ethereum and Solana stacks the SDK drags in for chains this site never
uses (elliptic-curve code that Arweave's RSA signing does not touch). I backed the install out and put the choice to the
operator, who chose to keep it off the site: the browser seals, the workstation service uploads, the wallet lives on the
server, and the SDK is isolated in `library-api/tools/arweave`. Side benefit: no wallet key in browser storage.

## 4. Every guard was proved by breaking it

Tests that pass on the first run prove little, so the load-bearing ones were mutated and had to fail:
the service refuses anything not starting with `CWP1` (a plaintext photo must never reach a permanent public network);
an upload is remembered per (photo, kind) so a retry cannot pay twice (each seal uses a fresh IV, so the bytes differ);
an index that cannot be opened with the current key is never overwritten; a container copy that does not match its
recorded SHA-256 is never uploaded. Each mutation turned exactly one test red.

## 5. Things only a real browser or a real run found

- Duplicate files uploaded twice (two byte-identical photos share an id): found by the first end-to-end promote run.
- The sealed-blob header was unauthenticated in rawkey mode (16 salt bytes ignored): found by a flipped-byte test; the
  header is now authenticated data.
- The lightbox re-fetched the same image forever: an effect read the value it wrote.
- The close button sat under the site nav on a phone (z-index).
- Re-dropping a file already dropped was silently ignored; the queue now only skips a file still in flight.
- Jump-to-year landed 10,000 px away: `content-visibility:auto` heights are estimates until laid out, so a long smooth
  scroll aims at where the target *was*.
- `python-multipart` is not in the live venv, so a multipart route would have stopped the whole service starting. Upload
  is a raw body for that reason.
- Port 8099 on this machine was already taken by something not mine; I used another and left it alone.

## 6. Briefs were leads: two earlier statements of mine did not survive

The "$21-33/GiB" figure above, and my first claim that the repo could hold display copies. A third: I had said the Turbo
upload path was "written from the type definitions"; the `price` and `status` commands have since been run against the
real network and the shapes held, but **`upload` has still never run**.

## 7. The metadata was captured; my own rule threw it away

Three uploads (`unknown.png`, `unknown-2.png`, `unknownsss.png`) showed "no date". The container held what it should:
each had `mtime_ms` (July and August 2019), no EXIF, no date in the name. The spec and `lib.mjs` said a file's modified
time is *never* a capture date. The operator's rule, learned on the VG galleries, is the opposite for the last resort:
these are copies of copies, so the modified time is the earliest trace left. It is now the fallback below manual, EXIF and
filename: day precision, `dateSource: 'mtime'`, labelled "last modified (earliest trace)" in the lightbox. Epoch zero,
pre-1980 and future times are rejected. `date-after-mtime` is not raised for it. Zeroed EXIF now falls through to it.
The spec's "mtime never fills a gap" line is now false; this doc is the correction. What was NOT done: taking the
earliest of several recorded dates (none of the three had a second one).

## 8. Two scrollbars: an overlay does not stop the page behind it scrolling

The lightbox is `position: fixed`, but nothing locked the document, so the page scrollbar sat beside the lightbox's own
and was grabbed first. Fix: an effect sets `overflow: hidden` on `html` and `body` while `current` exists (and clears it on
destroy), plus `overscroll-behavior: contain` and `min-height: 0` on the scrolling panes. Tests pass but none scroll;
this is unseen.

## Open

**Never verified, said plainly:**
- **Nothing has ever been uploaded to Arweave.** The service tests use a stand-in for the Node tool; `upload` is exercised
  only through that stand-in. No gateway fetch of a promoted file has happened.
- **Owed by eye:** the lightbox single-scrollbar fix (desktop and phone) and the three `mtime`-dated photos in the timeline.
- **The container and drag-and-drop are live but I have not clicked them on the live site**, with a real photo, on a phone.
- HEIC/RAW through the browser and promote; very large originals in browser memory (the original is held whole to seal it);
  an upload that fails mid-way restarts from zero (no resume); Safari and Firefox.
- Two promotions at once from two tabs both rewrite the same shard from the repo; the last commit would win.
- A re-promotion after a manual date change reads only the new year's shard, so the old record could linger in the old shard.

**Operator's calls:**
- How much to curate (about $0.24 per 5 MB photo at today's price), and card versus AR for funding the wallet.
- Whether people's names in the index are acceptable under the 2095 seal.
- The wallet: who creates it, where the backup lives (losing the file strands leftover credits).

**State the next session must not assume:**
- The live library-api is at `7f3d90f` (container only). The Arweave routes (`b619f37`) are pushed, **not pulled, not
  restarted**. Until that is done the promote panel says "The library service does not have Arweave upload yet."
- `/home/user/photos-container` on the SSD is the **only copy** of anything dropped so far. It has no backup. 109 GB free
  at the time; 25 GB of originals plus copies needs about 27 GB.
- Pre-existing, not mine: `tests/test_sync_from_vg.py::test_youtube_maps_channel_and_upload_date` fails in library-api on
  untouched code (checked against the clean tree).
- Site `package.json` is unchanged; the Turbo SDK must stay out of it.

## Resume here

**Next row: 7, deploying Arweave upload to the live service. It is production-facing and needs the operator's go and
wallet; do not start it unasked.** When approved, the exact steps are in `library-api/CLAUDE.md` § "Arweave upload":
`git pull` in `/data/library-api` (over HTTPS with the `gh` credential helper, as the site repo does), `cd tools/arweave &&
npm install`, a root-readable JWK wallet, fund it at ardrive.io/turbo, add `LIBRARY_ARWEAVE_CMD` and `LIBRARY_ARWEAVE_WALLET`
to `library-api.env`, `sudo systemctl restart library-api`, then promote **one** photo and fetch it from a gateway before any
more. `sudo` is passwordless on this machine. Previous deploy took a pull plus a restart and about six seconds.

- Branch/trees: site `main` at `52a5f7a` (pushed; the workstation pushes via the `gh` HTTPS helper, plain `git push` fails over SSH); library-api `main` at `b619f37` (pushed);
  live tree `/data/library-api` at `7f3d90f`.
- Nothing is running in the background; my test servers (ports 4173, 8197) are stopped and the throwaway wallet is deleted.
- Test recipe, for repeating the end-to-end checks (scratchpad may be gone): build the site with
  `PUBLIC_LIBRARY_API_URL=http://localhost:8197`, serve `build/` with `python3 -m http.server 4173` (it maps `/photos.html`,
  not `/photos`), run `python -m backend.api` from a library-api clone with `LIBRARY_PHOTOS`, `LIBRARY_API_TOKEN`,
  `LIBRARY_CORS_ORIGIN=http://localhost:4173`, `LIBRARY_WARM_INDEXES=0` and every DB path under a temp dir (never the live
  ones), plus `LIBRARY_ARWEAVE_CMD` pointing at `tests/fake_arweave_tool.py`; drive it with Playwright using
  `/usr/bin/google-chrome`, fake `cwc-admin-key`, `cwc-library-token`, `cwc-admin-pat` in localStorage, and a route that mocks the
  GitHub Git Data API. Use `kill $(lsof -ti:PORT)`, never `pkill -f`.
- Unlanded work: none. Everything is committed and pushed.

## 2026-11-30 — a review that was wrong about the backend, and one module with two tabs

Asked to review the photos work, add tag search ("see a tag, add it to the search", text still works) and a `memes`
tab that stays in parity. Tags already existed (tri-state chips, tag-aware text search); the gap was discovery. Built:
last-word tag suggestions in the search box (`suggestTags`/`pickTag`), removable active-tag chips outside the filters
panel, existing-tag hints in the edit form, and the whole page moved into `MediaBrowser.svelte` configured by
`collections.ts` so `/photos` and `/memes` cannot drift (`parity.test.ts` is the tripwire). library-api got
`register(app, settings, coll)` and `memes_root` (`LIBRARY_MEMES`); two new tests, 18 photo tests green.

**Correction to my own review.** I reported that library-api has no Arweave routes. That was true only of
`/data/library-api` on the workstation (HEAD was `7f3d90f`). Row 6 above names `b619f37`, which does not exist
there (`malformed object name`), so the Arweave work lives on another checkout (the laptop's, presumably) and was
never pulled here. "Missing" was the wrong word; "not on this tree" is the finding.

**Collision risk.** `92fa3ec` rewrites `register()` in `photos.py` on top of `7f3d90f`; `b619f37` also touches the
photo routes. Expect a merge conflict when the two meet. Resolve before deploying either.

## Open

- Never seen in a browser: the suggestion dropdown, chips, edit-form hints, `/memes` page. Logic is unit-tested only.
- `92fa3ec` is local to `/data/library-api`; not pushed, not deployed. Until it is, `/memes` says the service is not updated.
- `hidden_by_default` tags (spec) not built. `scripts/photos/*.mjs` still writes only the photos capsule.
- Unrelated red: library-api `test_sync_from_vg::test_youtube_maps_channel_and_upload_date`.

## Resume here

Next row: find where `b619f37` lives (laptop `library-api-local`?), reconcile with `92fa3ec` in `photos.py`, then
push and deploy library-api (`ssh -A`, see `../library-api/CLAUDE.md`), then look at `/photos` and `/memes` by eye.
Nothing is running in the background. Site is pushed (`66f90f2`, HTTPS via the `gh` helper; SSH push is refused).

## Follow-up (2026-11-30, later): the commit was on GitHub all along

`b619f37` was on `cwcorella-git/library-api` `main`; the workstation tree had simply never fetched it (SSH fetch fails
here, so `origin/*` was stale). An HTTPS fetch found it at once. So the earlier guess ("the laptop's checkout") was
also wrong. Rebased `92fa3ec` onto it: conflicts only in `app.py` (register both `photos` and `memes`, keep
`arweave.register`) and `db.py` (keep `arweave_*` and `memes_root`); `photos.py` merged clean. library-api suite: 1284
passed with `test_sync_from_vg` deselected; photos + arweave tests 29 passed. **Not pushed:** the push was refused by
the permission classifier, so the rebased `main` is local only and nothing is deployed.

Site, committed with this entry: `hidden_by_default` (`matches`/`filterEntries` take a hidden list;
`Collection.hiddenByDefault`, empty, so nothing is hidden until tags are named; 2 tests), and
`promote.mjs --collection photos|memes`. 492 tests, `npm run check` clean. Arweave routes exist for `/photos` only,
so memes cannot be promoted yet.

## Open (replaces the list above)

- library-api rebased `main` is local at `/data/library-api`; push and deploy are owed (needs the operator's go).
- Never seen in a browser: dropdown, chips, edit hints, `/memes`. Skipped this round (needs admin state plus mocks).
- Which tags are hidden by default is the operator's call.
- `test_sync_from_vg` red (unrelated).

## Resume here (replaces the one above)

Push `/data/library-api` `main` over HTTPS with the `gh` helper, then
`ssh -A ssh.veritablegames.com 'cd /data/library-api && git pull origin main && sudo systemctl restart library-api'`;
check `/photos` and `/memes` no longer say "service has not been updated". Then browser look via the ops Media tab.

## 2026-12-01: library-api deployed, music built (v1)

library-api rebased and pushed (`dfc6562`) and restarted: `/memes` and the Arweave routes went live (that was the "service has not been updated" message). `nsfw` is hidden by default on `/photos` (`9d050ce`). Music: spec `docs/superpowers/specs/2026-12-01-music-player.md`; site `ddcf39e`; library-api `704bdb9` (music container, signed stream URLs, Range). Suite 1285 passed (`test_sync_from_vg` deselected); site 499 tests, check clean.

**Open (replaces earlier lists):** nothing has been seen or heard in a browser: the player bar, track rows, an actual upload to `/music`, seeking, Media Session, tag dropdown, `/memes`. Exiftool's `Duration` for each format is untested beyond a wav. No cover art; audio is container-only (capsule tracks list but do not play); memes and music cannot be promoted to Arweave.

## Resume here (latest)

Upload one mp3 on `/music` and play it on the phone; fix what that shows (start with `MusicBar.svelte`, `player.svelte.ts`). Nothing running in the background.
