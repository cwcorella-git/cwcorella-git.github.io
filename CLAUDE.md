# CLAUDE.md — cwcorella-git.github.io

Personal site: journals, home page. Fully static. Live site at cwcorella.com (Cloudflare Pages); cwcorella-git.github.io is a minimal HTML archive mirror. All writes go through the GitHub REST API from the browser using a session-scoped PAT. No server — with one acknowledged exception, `/library` (see below).

## Hard constraints

- No server, no home server
- No free-tier service dependencies (no Netlify Functions, no Supabase, etc.)
- Open source tools only
- Decentralized hosting required (IPFS, nsite)
- Repo stored on GitHub

### The one acknowledged exception: `/library`

**`/library` breaks "no server", knowingly.** It is backed by `library-api`, a FastAPI
service on the workstation holding ~100k documents in SQLite+FTS5. Nothing else on the
site does this, and nothing else should.

Why it was accepted: 100k documents (~2.7GB of bodies, plus a similar amount again in the
FTS index) cannot be prerendered, and the corpus is private. Every other page stays static
and decentralizable; the constraint above still governs **everything a visitor can reach**.

What keeps the exception contained:
- `/library` is **admin-gated in full** — `src/routes/library/+page.svelte` bounces
  non-admins. It is never public, and it is not in the archive mirror.
- If `library-api` is down, `/library` degrades to an error state. **The public site is
  unaffected** — it has no runtime dependency on the service.

Do not extend this exception to any public-facing page without deciding to break the
constraint again, deliberately.

### The second acknowledged exception: the `/photos` container (decided 2026-11-29)

**`/photos` also uses the workstation service, knowingly.** Dropping photos on `/photos` stores them at full quality
in a private container served by the same `library-api` (routes `/photos*`, `backend/api/photos.py`, files under
`/home/user/photos-container` on the SSD). Operator's call, between three options (browser storage, a folder, this):
~25 GB of originals does not fit in a browser or in git, and the phone is the operator's main device.

Same containment as `/library`: admin-gated (the page bounces non-admins; every API route needs the operator bearer
token); public pages have no dependency on it; if the service is down or not yet updated, `/photos` says so and still
shows the sealed capsule. Nothing from the container is committed to this repo until a photo is **promoted**: the
page seals it with the content key in the browser, sends only that ciphertext to the service (`/photos/{id}/arweave/*`),
which uploads it to Arweave with a wallet kept on the server (`tools/arweave`, ArDrive Turbo; its SDK and dependencies are
deliberately NOT in this site's `package.json`: they add ~24 audit warnings, 3 critical). The service never sees the key,
and refuses anything that is not sealed (CWP1). Then the page commits the sealed thumbnail and index shard here.
Spec: `docs/superpowers/specs/2026-11-28-photo-capsule.md`.

### The third acknowledged exception: VG's journals on `/journals` (decided 2026-12-12)

The admin journals page also lists Veritable Games' journals (`wiki.notes`) and can create, edit and trash them,
through `library-api` (`/journals*`, operator token only; its Postgres role has no DELETE). VG is master.
Journals that are only cwcorella's stay in this repo and never go into VG's database.

**Snapshot**: `journal-snapshot.timer` (workstation user unit, daily) runs `scripts/snapshot-journals.mjs` in its own
clone and pushes `static/docs/private/vg/` (format: `src/lib/journals/capsule.ts`). It holds only the public key;
the private key is `private.enc`, under the content key. Notes that look like they hold a secret are held until the
operator taps include or keep out on the page. So `main` moves on its own: pull before pushing.
Spec: `docs/superpowers/specs/2026-12-12-shared-journals.md`.

### The fourth acknowledged exception: `/papers` (decided 2026-12-17)

View-only storage for the operator's paperwork (tax, medical, pay, bank), on library-api (`/papers*`,
`backend/api/papers.py`, files under `/home/user/papers-container`, unencrypted, operator token only). Same
containment as `/photos`: admin-gated, no public dependency. **No document, file name or extracted text goes
into either repo, a commit message, a session doc or a test fixture.** The source folder is on the laptop
(external drive) and is read-only to agents.

## Stack

| Layer | Choice |
|---|---|
| Framework | SvelteKit 2 + Svelte 5 (runes) |
| Adapter | `adapter-static` — fully prerendered, no SSR |
| Hosting | Cloudflare Pages (`cwcorella.com`) + GitHub Pages archive (`cwcorella-git.github.io`) via GitHub Actions on push to `main` |
| Build | Vite / `npm run build` → `/build` |
| Node | 20 (`nvm use 20`) |
| Tests | Vitest — `npm test` |
| Type-check | `npm run check` |

## Key commands

```bash
npm run dev       # local dev server
npm run build     # production build → /build
npm run check     # svelte-check + tsc
npm test          # vitest
```

## Architecture

**Writes**: GitHub Git Data API — blobs → tree → commit → ref PATCH, fast-forward only; if `main` moved meanwhile the same files are rebuilt on the new head. See `src/lib/admin/github.ts`.

**Admin activation**: Triple-backtick (` ``` `) typed outside any input field. PAT, content key, key mode and the library token are stored in **`localStorage`** (`cwc-admin-*`, `cwc-library-token`), so admin survives new tabs and restarts until deactivated. **Correction 2026-09-26: this line said `sessionStorage` only; the code moved to `localStorage` in `6a2cd67` (2026-07-17).** The library's new-tab and bookmark links depend on it. Admin has one header button, `⊙`, opening `AdminPanel.svelte` with tabs look (scene, glass), nav and keys (mid-session PAT/key updates, passkey, time capsule, logout); visitors get only `◐`, a one-tap sky/ink toggle (2026-12-17). Phones open the login by holding the home footer. **Passkey sign-in** (2026-12-14, `src/lib/admin/passkey.ts`): the key and tokens, encrypted under a passkey's PRF output, are committed to the public `static/passkey.json`; whoever holds that passkey holds admin.

**Encryption**: Two modes — `passphrase` (PBKDF2 SHA-256 200k iterations → AES-256-GCM, 16-byte random salt) or `rawkey` (AES-256-GCM direct, 64-char hex or 44-char base64). Mode stored in localStorage. Auto-detected on decrypt from `EncryptedDoc.salt` (empty = rawkey). All call sites use `adminState.encryptContent()` / `adminState.decryptContent()`.

**Books data**: `src/lib/books.json` — 902 books, `BookLink[]` schema: `[{ name, url }]`.

**Resources** (`/resources`, public): `src/lib/resources.json`, new links are added to that file by hand (operator, 2026-12-19; the exporter keeps them). Older entries are baked from the workstation-only saved-links catalogue (`~/Projects/apps/saved-links`). Only entries with `public: true` (mark with `mark_public.py` there) are exported by `node scripts/export-public-links.mjs --confirm`; the exporter refuses private/credential/personal/secret-query entries and exits non-zero. Edit catalogued entries in saved-links, not in the JSON. Spec: `docs/superpowers/specs/2026-11-25-vg-auth-bridge-and-public-links.md`.

**Docs**: `static/docs/public/*.md` (plaintext), `static/docs/private/*.enc` (AES-256-GCM JSON).

**Journals**: `static/docs/private/journals/` — index + entries all encrypted. Slugs are word-based (top-3 nouns via `compromise` NLP, e.g. `bread-morning-quiet`). `journalCache` (in-memory) lets reader/editor open newly created entries before the write queue commits. `draftStore` persists the pending journals-index payload to localStorage across hard refreshes. Rapid creates are safe — `writeQueue.push()` merges `extraUpdates` keyed by file path.

**Links**: `static/docs/private/links-index.enc` — 2,094 encrypted bookmarks, 10 categories. Single encrypted JSON index; no per-entry files.

**Library** (`/library`) — the one server-backed page; see "The one acknowledged exception" above. Admin-gated in full. Detail below under "Library subsystem".

**Theme**: one look, `sky` (2026-10-21; the other palettes retired, see `docs/superpowers/specs/2026-10-21-visual-refresh-brief.md`), following the day via Sky.svelte, over the original nature scene (`Garden.svelte` + `src/lib/garden/`, restored 2026-10-21 from `garden-archive`; it only draws, Sky.svelte owns the colours). Text is picked against the garden's own sky bands (`src/lib/garden/backdrop.ts`), and the glass thickens at sunset only as far as 4.5:1 needs; `contrast.test.ts` checks every quarter-degree of sun altitude. Glass strength is admin-tunable (`src/lib/admin/glassTune.svelte.ts`): defaults, then `static/glass.json` (the panel's one `publish` button commits scene, glass and nav together from the browser, `publish.svelte.ts`, so pull before pushing), then the browser's own. First paint replays the garden's last colour (`src/app.html`). UI face is self-hosted Libre Franklin; no monospace labels. Plus `ink`, solid and opaque: VG's colours, the palette for judging formatting as VG shows it (rulings R8); it hides the garden.

**tlock time-capsule**: Content key sealed 2026-06-11 to drand Quicknet round 751,863,412 (unlocks 2095-02-13). Stored at `static/docs/private/content-key.tlock`. `archiveState.tryUnlock()` called on page load when `isUnlockDay()`. The keys tab has a time capsule section showing seal status; auto-reseals when content key is updated.

## Library subsystem

The largest thing on the site and the only one with a backend. **It spans two repos** — nothing here works without knowing that.

### The two surfaces

| | Where | What |
|---|---|---|
| Frontend | this repo — `src/routes/library/`, `src/lib/library/`, `src/lib/components/library/` | The admin-only page |
| Backend | **`~/Projects/library-api`** (own repo: `cwcorella-git/library-api`) | FastAPI + SQLite/FTS5 over ~100k docs |

**Deploying the backend is not `git push`** — the service runs from `/data/library-api/`
on the workstation and must be pulled + restarted there over `ssh -A` (the workstation has
no GitHub key of its own). Full deploy command, env/token location, and API traps:
**`../library-api/CLAUDE.md`**.

**Its CORS origin is the production domain, so `localhost:5173` cannot reach it.** Local dev and
Playwright verification must mock `/facets`, `/documents`, `/curation/stats`, `/tags`. Mocks
resolve instantly, which is exactly why they miss latency and failure bugs — see the caution below.

### Ship order: frontend first

The frontend must be able to survive an un-upgraded API (every new field is optional with a
defined fallback), but the reverse is not automatic: a **new API can break an old frontend**.
It happened — source-attributed facet buckets introduced duplicate collection names, and the
deployed page keyed a Svelte 5 `{#each}` on name, which is a hard runtime error.
**Deploy the frontend guard first, then the API.**

### The corpus, as measured

Census numbers (100,417 docs; per-source counts; the visibility-history correction) live in
`docs/STATE.md` — **measure, don't guess**; do not re-derive "visibility restates source",
that reading was wrong and its correction is recorded there.

### Invariants — break these and it fails silently

- **`filtersToParams()` in `src/lib/library/libraryLogic.ts` is the ONE filter→param mapping.**
  `/documents` and `/anchor-offset` must send identical filters: the rail computes row offsets,
  so if it filters differently from the list it scrolls to the wrong row with no error. A second
  copy of this mapping is exactly how that happened.
- **A collection is a category WITHIN a source**, not a sibling. `library-api`'s `sources.py`
  sets `collections=[row["category"]]`. Facet buckets are keyed `(source, name)`.
- **`buildCorpusTree` keeps raw `name` keys** — those are what `source=` sends. Only the
  *display* is mapped, via `sourceLabel()`. A mapped value reaching a filter sends
  `source=Anarchist Library` and silently returns nothing.
- **`/facets` is six aggregates over 100k docs** (~250ms unnarrowed, ~700ms narrowed). Refetch
  **only** when the corpus source changes. It is guarded by `_facetsEpoch` (newest wins) and is
  **non-fatal on the refetch path** — a mid-session failure must not set `_status`, because the
  controls are gated behind `status === 'ready'` and would all unmount, leaving no way to recover.
  The same rule binds **every per-document write**: `setDecision` and `saveEdit` toast instead of
  calling `_mapError`. `_mapError` is for whole-page load failures only.
- **Publication requires BOTH marks, plus a free licence: `is_public = keep AND visibility == 'public'
  AND license ∈ FREE_LICENSES`** (2026-09-25; `library-api/docs/STATUS.md` has the current state).
  `keep` puts a document on VG; with the other two it is public there, otherwise it is admin + developer
  reference only. A document with
  no curation row is never published, whatever its visibility — publishing uncurated material
  exposes private documents, while failing to publish a curated one is a missing click. Never
  weaken this to visibility alone; `test_undecided_and_public_is_NOT_published` exists to stop it.
- **Effective visibility is overlay-merged** (`edit_flags.visibility` over `library.db`), and it is
  resolved in three places — the detail read, the list read, and `plan_publish`. They must agree.
  Filters and facets have resolved it since 2026-09-09. Verify a marking session with
  `python -m scripts.reconcile --plan` in library-api.
- **The reader is stale-while-revalidate: `_openIndex` advances synchronously while the PREVIOUS
  `_openDoc` stays mounted.** Anything acting on "the current document" must require the reader to
  be loaded *and* `openDocStatus === 'idle'`, or it acts on the old document while stamping the new
  row — silent curation corruption, no error. This is why keyboard gating lives in the pure
  `src/lib/library/keyLogic.ts` and not in `DocReader.svelte`: in the component it had no test
  harness, and the suite could not catch a regression. **Keep it pure.**

- **The URL is the library's state, and it has two shapes** (2026-09-26,
  `src/lib/library/urlLogic.ts`, pure and tested): `/library?q=…&source=…` is the
  list; `/library/<source>/<slug>?…` is a document over that list. `(source, slug)`
  is unique and never edited in library-api, so a document's address survives title
  edits. Rows are real `<a href>`s: a plain click opens in place, anything else is
  the browser's (new tab, copy link). `/library/*` is not prerendered;
  `static/_redirects` serves the SPA shell for it with 200.
- **`page.url` is stale while a document is open.** Opening, advancing and closing
  use SvelteKit shallow `pushState`/`replaceState`, which move the address bar but
  leave `page.url` at the last real navigation. `LibraryView.svelte` reads
  `location` and follows `popstate`. Reading `page.url` there broke Forward and Escape.
- **No `pushState`/`replaceState` before the router has mounted** (`routerReady`,
  set in `afterNavigate`). A URL rewritten on arrival threw inside SvelteKit
  (`reading '$set'`) and left the page on "loading library…" for good.
- **Verify URL behaviour with `scripts/e2e/library-links.sh`**: a seeded real
  library-api, the built site served like Pages, Chromium. Both bugs above passed
  type-check and unit tests and were caught only there.

### Reading list ↔ library

- **The reading list lives in the library (2026-11-26).** `/reading` is retired (`/reading` 302s to `/library?to_read=1`, which is admin-gated, so visitors no longer see a list). 917 entries are in library-api's `edits.db` (`reading_item`/`reading_link`, 264 attached to documents, 653 stubs), operator-private: never sent to the VG token. `src/lib/books.json` is now a frozen snapshot, kept for `resolveBookDoc` and the parity script (`library-api` `python -m scripts.reading_parity`); do not edit it. `x` on a card removes from to-read, never a curation delete.

- **A withheld body and an absent body must be indistinguishable to a visitor.** Whether a
  text is in the corpus is itself private. `resolveBookDoc` in `src/lib/bookDocLogic.ts` is
  the one gate, and its `links` result deliberately carries no field naming the withheld
  document — so the two cannot drift into branches that render differently. Never add a
  "not available to you" state, and never refuse to open a book: refusing was the original
  leak (`reading/+page.svelte` toasted 'no source available'). Pure, and tested, for the
  same reason as `keyLogic.ts`.
- **Full text is baked at build time, never fetched.** library-api is bearer-token auth,
  CORS-pinned to the production domain. A public page that called it would extend the
  `/library` exception instead of containing it. `scripts/export-library-docs.mjs` writes
  plain files; `scripts/lib/match-books.mjs` holds the matching, shared with the report so
  the two cannot disagree about what matched.
- **Republication needs the document's own `license`, and a corpus-policy licence is not a
  per-text finding.** It is least reliable for book-length works, hence the 40k-word gate.
  Details and the funnel: `docs/STATE.md`.
- **books.json is written minified with no trailing newline**, byte-identical to
  `state.svelte.ts`'s `JSON.stringify(payload.books)`. Pretty-printing it makes the next
  in-browser sync rewrite all 903 entries.

### Caution when verifying

The live API can't be reached from localhost, so visual checks run against mocks — and mocks
**resolve instantly**. Two real bugs (a stale-response clobber and a facet-refetch race) survived
mocked verification precisely because of this. A mocked backend cannot falsify a claim about slow
or failing requests. Reason about those paths directly, or measure.

### Specs and plans

`docs/superpowers/specs/` and `docs/superpowers/plans/` — 9 specs, 8 plans, all `*library*` or
`*sp[12]*`. Start with `2026-07-14-library-platform-architecture.md`. **Read a spec's revision
notes before trusting its body**; several were written before anything had queried the real corpus.

**Archive mirror**: `scripts/build-archive.mjs` generates `archive-build/` — minimal HTML (no SvelteKit, no JS) with home content, reading list, and a download link for `archive.zip`. The zip bundles all `.enc` files from `static/docs/private/` plus `content-key.tlock` and a `README.txt` explaining the decryption chain. GitHub Actions deploys this to GitHub Pages on every push.

## Key files

See `docs/STATE.md` for the full annotated file map. Anchors: admin writes in
`src/lib/admin/github.ts`, shared reactive state in `src/lib/admin/state.svelte.ts`,
crypto only via `src/lib/admin/crypto.ts`.

## Current status

Done / not-done lists live in `docs/STATE.md`. Update them there, not here.

## Patterns and conventions

- **Commit directly to `main` and push once the work is verified — never open a PR, never ask before committing** (operator, 2026-09-25). A push redeploys the static site.
- Svelte 5 runes throughout (`$state`, `$derived`, `$effect`) — no legacy Svelte 4 reactivity
- Module-level `$state` in `.svelte.ts` files for shared reactive state
- GitHub API writes always use the Git Data API (blobs → tree → commit → ref PATCH), never the Contents API PUT for multi-file commits
- Toasts for all user-facing feedback — `import { toast } from '$lib/admin/toast.svelte'`
- No `window.prompt()` or `window.alert()` anywhere
- Encryption always via `adminState.encryptContent()` / `adminState.decryptContent()` — never roll ad-hoc crypto or call `encryptDoc`/`decryptDoc` directly from components

## Memory files

Extended notes in `~/.claude/projects/-home-user-Projects-cwcorella-git.github.io/memory/`:
- `theme.md` — current 6-palette values, darkGlass architecture, per-frame var formulas
- `css-vars.md` — all :root CSS vars, text hierarchy rule, rgba() convention
- `admin.md` — admin flow, KeyMode, write queue, journals, tlock
- `link-sorting.md` — links sorting progress, remaining tasks, sort-links.mjs CLI docs
