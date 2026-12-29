# STATE — measured numbers, file map, done/not-done

Offloaded from CLAUDE.md 2026-09-06. Point-in-time facts live here; invariants and
imperatives stay in CLAUDE.md.

## The corpus, as measured (2026-07-17 — not guesses)

| source | docs | categories |
|---|---:|---:|
| youtube | 60,726 | 1 (named `transcript`) |
| anarchist | 24,594 | 26 |
| marxist | 12,576 | 8 |
| user | 2,521 | **0** |

100,417 total. `needs_formatting`: 317 (0.3%).

`visibility` read private 97,896 / public 2,521 at that measurement — **`public` was
exactly the `user` count.** Do NOT conclude from this that visibility restates source
(CLAUDE.md said so until 2026-07-18; it was wrong). That reading was an artifact of two
separate defects: VG shipped all-public so `bootstrap.py` had never run, and `sources.py`
hard-coded `visibility="private"` for anarchist/marxist/youtube regardless of their real
`is_public`. Both are fixed. Visibility is now an independent, editable axis.
33 languages, but `en` / `en-US` / `en-GB` are **separate buckets**. 65,780 undated (65%);
youtube is entirely undated. Tags: ~12k distinct, and `/facets` caps its list at **200** by
design (a full list is a ~400KB response through the tunnel) — `GET /tags?q=` serves the tail.

**Amended 2026-09-17:** visibility now reads private 97,975 / public 2,442. 79 `user`
documents moved to private — complete in-copyright books, identified by matching the
reading list against the corpus. Nothing had been published (that needs
`decision == 'keep'` AND `visibility == 'public'`, and every curation row is `delete`), so
it was a latent trap, not an exposure. Reversal snapshot:
`/data/backups/user-books-visibility-2026-09-17.jsonl.gz`.

## Licence policy (2026-09-17)

`documents.license` was NULL for all 100,417 rows since cutover — wired end to end
(schema → loader → upsert) and never supplied a value. Now backfilled per source by
library-api's `scripts/backfill_license.py`, from `SOURCE_LICENSE` in `backend/sources.py`:

| source | licence | republishable |
|---|---|---|
| anarchist | `anti-copyright` | yes |
| marxist | `free-distribution` | yes |
| user | NULL | no — scraped third-party material |
| youtube | NULL | no — other people's transcripts |

This is a **corpus-policy assertion, not a per-text verification**, and it is least
reliable for book-length works: theanarchistlibrary hosts books by living authors on
commercial presses that it cannot relicense. NULL means "deny until cleared", never
"no licence needed". A licence says a text MAY be republished — publication still
requires both curation marks.

## Reading list ↔ library (2026-09-17)

`scripts/match-library.mjs` reports; `scripts/export-library-docs.mjs` writes; matching
is shared in `scripts/lib/match-books.mjs` so the two cannot disagree. Baked at build
time — no public page may depend on library-api at runtime.

263 of 903 books have a body (225 exact title matches). Funnel:
**263 matched → 178 licence-cleared → 174 unambiguous → 125 written.**
Held: 85 on licence, 49 over the 40,000-word gate, 8 where one document was claimed by
more than one book — an ambiguous body is dropped, since the wrong text under a title is
worse than none. One of those four collisions was a real duplicate (Holmgren's
*Permaculture*, rows 470/472) and is merged, 903 → 902 books. The other three are
**distinct books sharing a title** — two *Anarchism in the United States*, two *Anarchism:
A Very Short Introduction*, and Bookchin's two *Third Revolution* volumes — so their
documents stay excluded. Title alone cannot separate them.

The 40k gate is a weak proxy for licence that fails safe. It is not a solved problem:
the held 49 include both plainly public-domain classics and recent commercial titles, and
separating them needs author death dates, not word counts.

## Key files

```
src/lib/types.ts                     — Book, BookDoc, BookLink, JournalMeta, LinkMeta interfaces
src/lib/books.json                   — 902 books, BookLink[] schema
src/lib/content/home.json            — { "content": "..." } single markdown field
src/lib/admin/github.ts              — getFile, putFile, commitFiles (force:true PATCH)
src/lib/admin/state.svelte.ts        — adminState, bookFormState, booksState, writeQueue, journalCache, linksState
src/lib/admin/crypto.ts              — AES-256-GCM encrypt/decrypt, importRawKey, passphrase + rawkey paths
src/lib/admin/slug.ts                — word-based slug generation via compromise NLP (browser, dynamic import)
src/lib/admin/markdown.ts            — marked renderer + extractToc
src/lib/admin/tlock.ts               — drand tlock encrypt/decrypt, sealContent, sealContentKey
src/lib/admin/archive.svelte.ts      — archiveState (2095 unlock flow)
src/lib/admin/toast.svelte.ts        — toast queue (error/success)
src/lib/admin/theme.svelte.ts        — PALETTE definitions + themeState (sky + ink)
src/lib/admin/draft.ts               — draftStore (localStorage draft persistence)
src/lib/components/Sky.svelte        — CSS var time-of-day lighting (no canvas)
src/lib/components/AdminDrawer.svelte
src/lib/components/AdminToolbar.svelte
src/lib/components/KeysTab.svelte — mid-session PAT/key/mode update + logout
src/lib/components/BookForm.svelte
src/lib/components/DocReader.svelte
src/lib/components/HomeEditor.svelte
src/lib/components/Toasts.svelte
src/lib/components/YearPicker.svelte
scripts/enrich-links.mjs             — Open Library enrichment script
scripts/sort-links.mjs               — CLI for batch link sort/inspect/move/delete/retag
scripts/encrypt-journals.mjs         — local tool: encrypt writing dir → static/docs/private/journals/
scripts/build-archive.mjs            — generates archive-build/ (minimal HTML + README.txt for GitHub Pages)
static/docs/private/content-key.tlock — tlock-sealed AES content key (unlocks 2095-02-13)
static/.nojekyll                     — prevents GitHub Pages from running Jekyll
.github/workflows/deploy.yml         — two parallel jobs: deploy-live (Cloudflare Pages) + deploy-archive (GitHub Pages)
```

## Current status

**Done**: Admin system + settings panel (PAT/key show-hide, time capsule seal), reading list (902 books, 898 sourced), journal CRUD, homepage inline editor, doc reader, local-first write queue (10s debounce + manual sync), AES-256-GCM encryption (passphrase + raw key modes), 41 Vitest tests, one time-of-day look (sky) over the restored nature garden, plus `ink` for VG formatting checks, tlock time-capsule (sealed 2026-06-11, unlocks 2095-02-13), encrypted links page (2,094 bookmarks, 10 categories), dual-deploy (Cloudflare Pages live + GitHub Pages archive mirror with encrypted zip), library visibility axis (editable public/private independent of keep/hide/delete; P/F mark keys), library keyboard triage (reader-only: `←`/`→` navigate, `Delete`/`K`/`H` decide-and-advance, no UI hints — one curator), reading list ↔ library full text (125 baked docs; licence policy + backfill; the reader no longer reveals that a withheld body exists). Public `/resources` (2026-11-25): 421 saved-links entries, opt-in `public` flag in `~/Projects/apps/saved-links`, baked into `src/lib/resources.json` by `scripts/export-public-links.mjs` with leak gates; jump-to list. Game-assets tab on `/resources` (2026-12-13): 1,478 asset-index records with filters, cards, details, compare (4) and 58 families; baked into `static/resources/assets-{index,detail}.json` by `scripts/export-game-assets.mjs --confirm` (allowlisted fields plus a wording gate; screenshots go in `static/resources/shots/<id>.webp`). Signed in, the same tab shows project fit, state, priority, notes and the plan (sealed in `static/docs/private/assets.bin`) and can hide a record (`static/resources/hidden.json`). Garden keeps its shape across window sizes (`TERRAIN_EXAGGERATION`) and rebuilds over frames after a resize. Archive mirror now builds and deploys in two jobs (a single job raced and lost the artifact).

**Photos and memes (2026-11-30)**: `/photos` and `/memes` are ONE module with two configurations (`src/lib/photos/collections.ts`; page = `src/lib/components/MediaBrowser.svelte`; each route is a 9-line wrapper). Improve the module, never one tab: `parity.test.ts` fails if the routes diverge or shared code names a collection. Memes have their own container on library-api (`/memes*`, `LIBRARY_MEMES`, own folder + database) and their own capsule folder `static/docs/private/memes`. Tags: typing in the search box offers matching tags (last word only; arrows + Enter/Tab, or click), picking one moves it into the filter and keeps the other words as text; active tags show as removable chips with the filters panel closed (Backspace on an empty box removes the last); the edit form offers existing tags so spellings are reused. **Gaps**: the promote button needs library-api with both `b619f37` (Arweave routes) and `92fa3ec` (memes); they were rebased together on the workstation but the push and deploy were still owed at the time of writing, and the Arweave routes serve `/photos` only (memes cannot be promoted yet). Hidden tags (`Collection.hiddenByDefault`): photos `hidden`, `personal`, `selfie`, `nsfw`; memes `hidden`, `personal`. Off the timeline until a "show" switch in the filters panel (never persisted) or including the tag; this hides from view, it is not access control. Edits made after promotion reach the sealed index only through the “update sealed index” button (`src/lib/photos/resync.ts`: rewrites index shards in the repo, nothing on Arweave; memes cannot be promoted yet). Operator 2026-12-12: hidden-tag photos stay behind the switches in the 2095 view. `select` mode on image collections adds/removes tags on many container photos. `scripts/photos/promote.mjs` takes `--collection photos|memes`. The suggestion dropdown has no browser test and has never been seen in a browser.

**Avatars (2026-12-17)**: `/avatars` is a fourth collection (third image one), own container (`LIBRARY_AVATARS`, `/home/user/avatars-container`); only `hidden` is hidden by default.

**Video (2026-12-14)**: both image containers take video (to 4 GB; 32 MB chunks above 32 MB, resumed by re-choosing the file), originals kept, poster via ffmpeg, playback by signed `stream` URL; no promote for video. Photos hides `motion` by default too. Containers are on the SSD; a parked plan to move originals is in `godot-stream` `docs/media-storage-tiering-plan.md`.

**Marking and selection (2026-12-29)**: image collections select by Ctrl/Cmd-click, Shift-click, Ctrl+A or touch long-press; the bulk bar sits at the bottom so starting a selection does not move the grid. A letter key toggles a hiding tag (first letter of each in `hiddenByDefault`, `markLogic.ts`) on the open item or the selection; marking the open item out of view advances to the next; `z` / Ctrl+Z undoes the last mark. Arrows move a cursor over the grid (the focused thumbnail): letters mark it, Space selects, Shift+arrows extend, Enter opens. Checked in Chromium against a mocked service, not on a real phone.
Selection tags save on entry (Enter, comma, tapped suggestion, or `done`); tags on the selection come off by tapping them. The selection stays put after adding.
The viewer lists every date in the file (camera, file name, modified, added). The `undated` tag (key `d`) makes the page ignore all of them, for later copies with misleading dates; the file is untouched and removing the tag restores them.

**Music (2026-12-01)**: `/music` is the third collection (`kind: 'audio'`): rows instead of thumbs, a docked player bar (`MusicBar`, `src/lib/music/`), signed-URL streaming from library-api's `/music` container (`LIBRARY_MUSIC`). Never played in a browser; no cover art, no capsule or Arweave for audio. Spec: `docs/superpowers/specs/2026-12-01-music-player.md`.

**Not done**:
- Homepage actual content (currently placeholder)
- Photo gallery system
- IPFS + DNSLink deployment
- nsite/Nostr deployment
- StaticCrypt password-protected sections
- Links: ~100 domain-only titles to fetch, dead link check
- Library ↔ reading list: 49 book-length works held by the word gate need per-title
  licence calls (author death dates, publisher — not word counts). Deferred by decision
  2026-09-17: the gate stands. 85 held on licence, almost all complete in-copyright books
  that should stay held. 3 documents remain claimed by two list entries each — all
  distinct books sharing a title, which the matcher cannot separate without an author
  signal; the safe outcome (exclude) is what happens today.


## Reading list into the library (2026-11-26)

Imported 917 books into library-api `edits.db` (264 attached, 653 stubs, 1,878 links, 3 read); parity vs `books.json` 0 differences. `/reading` retired with a redirect to `/library?to_read=1`; nav entry and archive-mirror section removed. Stub editing (title, author, year, category, links) and a `+ to read` button on library documents are built (unit-tested, never seen live). **Not built:** reading-side hint fields for matched documents (the editor's details section writes the document's own metadata). A stub's year cannot be cleared (the API reads null as leave-alone). **Never verified live:** `/library` reading controls in a browser; `/documents` timing with the list populated. Spec: `docs/superpowers/specs/2026-11-25-reading-into-library.md`.

## Thoughts (2026-11-28)

Rocks in the garden (sky) and any non-interactive click (ink) open a box; admin only. Notes are one encrypted file, `static/docs/private/thoughts.enc`, written through the write queue (`domain: 'thoughts'`). They float back as a Poisson process with a saturating rate, `lambda(n) = LAMBDA_MAX*n/(n+K)` (`src/lib/thoughts/thoughtLogic.ts`): hours apart at n=1, never faster than one per 20 min. Home panel starts minimised (`cwc-home-open`). Plant mouse force cut (radius 90→55, push 90→22). Not yet checked in a real browser.

## 2026-12-14: phone sign-in, first step

- Holding the home page footer (~0.7s, then release) opens the admin login (`src/lib/admin/longPress.ts`).
- PRF passed on the operator's iPhone 2026-12-14; the test page is removed.
- Passkey sign-in: Settings > passkey sign-in saves content key, PAT and library token, encrypted under the passkey's PRF output, to the public `static/passkey.json`; the login dialog then offers "unlock with passkey" (`src/lib/admin/passkey.ts`). Verified in emulated Chrome; **not yet used for real**. After a PAT or key change, press "update saved keys".
- Nav links collapse into a menu when they do not fit.

## 2026-12-17: one admin panel

Theme, nav, scene and admin buttons became `⊙` (`AdminPanel.svelte`: look / nav / keys tabs, one `publish`) plus `◐` for everyone. `ThemePanel` is gone. Operator's picks: three tabs, a dark toggle for visitors, one publish.

**Papers** (`/papers`, admin): view-only documents on library-api; categories and tags. PDFs are drawn with pdfjs-dist (legacy build, loaded on open). See CLAUDE.md, fourth exception.
