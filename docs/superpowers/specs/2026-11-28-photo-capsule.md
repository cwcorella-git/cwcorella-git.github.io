# Photo capsule (`/photos`) — spec, draft for review

Status: **proposed, nothing built.** Written 2026-11-28 after an investigation; see "Unverified" at the end.

## Goal

Preserve ~25 GB of personal photos (possibly curated) the way journals are preserved:
encrypted in the browser, sealed under the same content key (tlock, opens 2095-02-13),
admin-only, no server. A timeline builds up slowly as photos are added on the operator's own
schedule. Photos can be tagged, filtered, and given descriptions.

## Constraints found in the repo

- Writes are `commitFiles` (Git Data API), which base64-encodes **strings**. Binary needs a new path.
- Git keeps everything forever. `.git` is 48 MB today; GitHub advises staying under ~1 GB.
  Originals cannot live in this repo.
- Cloudflare Pages: 25 MiB per file, 20,000 files per site. Every thumbnail counts.
- Every push redeploys the site. `build-archive.mjs` zips all `.enc` files, so photo files must be
  **excluded** from `archive.zip` (decided 2026-11-28).
- Encryption hides content, not shape: file names must be opaque, sizes stay visible.

## Storage tiers (decided direction)

| Tier | Where | Contents |
|---|---|---|
| Index | repo, encrypted (`static/docs/private/photos/index-<year>.enc`) | all metadata, tags, descriptions, Arweave ids |
| Display | repo, encrypted (`photos/d/<id>.enc`) | ~2000 px WebP/JPEG, ~400 KB, EXIF stripped |
| Thumb | repo, encrypted (`photos/t/<id>.enc`) | ~20 KB |
| Original | Arweave, encrypted, one file per photo | full quality; id stored in the index |
| Cold copy | operator's own disks (+ optional M-DISC) | originals, outside this system |

Repo budget: display+thumb ≈ 420 KB/photo, so ~2,500 photos per GB. At 25 GB of originals
(~5–8k photos) the repo would reach 2–3 GB, over the advised limit, so **curate, shrink the
display copy, or move display copies to Arweave too**. Open decision.

## Arweave (originals)

- Permanent, pay once, public. Upload only ciphertext (same AES-256-GCM key). Irreversible.
- Via ArDrive Turbo (card or crypto). Uploads under 100 KiB free.
- Cost is volatile; sources disagree. ~$21/GiB protocol fee (2026-07-18), ~$32.56/GiB via Turbo card.
  25 GB ≈ $525–$825. Re-check the live calculator before paying.
- Risk: permanence is an economic bet (endowment vs falling storage cost). Keep the cold copy.
- The index is the only map from photo to Arweave id. It is already triple-held (git, Pages, archive mirror).

## Metadata (per photo, inside the encrypted index)

```
id            content-hash-derived, opaque (also the file name)
v             schema version
taken         ISO datetime + UTC offset, or partial ("1998-07", "1998")
precision     exact | day | month | year | approx
dateSource    exif | filename | manual | file-modified
place         free text
gps           {lat, lon} from EXIF, kept ONLY here (stored image is re-encoded, EXIF stripped)
description   free text, editable later
tags[]        free tags
people[]      names
album         event/trip
favorite      bool
camera        {make, model, lens}
orig          {name, bytes, width, height, sha256}   sha256 de-duplicates re-uploads
ar            Arweave tx id of the encrypted original, or null
added         ISO date of import
```

Why `precision` and `dateSource`: scans and old prints have no EXIF; "summer 1998" must be
representable, and a measured date must be distinguishable from a guessed one. No date → "undated" bucket.

Editing a description or tag rewrites only the index.

## Index scale

Whole index decrypted and filtered in memory (same as journals). ~0.5 KB/photo → 8k photos ≈ 4 MB.
Shard by year (`index-1998.enc`, `index-undated.enc`) so a new photo rewrites one small file.

## Flow

1. Pick files (batch). Hash original, read EXIF (client-side).
2. Dedupe against index by sha256.
3. Canvas re-encode → display + thumb (strips EXIF). Encrypt each: raw `iv|ct` bytes, not JSON-base64.
4. Optional: encrypt original and push to Turbo; record tx id.
5. Queue repo files + updated year index via a new binary-capable `commitFiles` path.
   Batch ≲ 10 MB per commit; the existing 10 s debounce merges per file path.
6. UI: timeline by year/month, tag/people/album/place filters, search over descriptions, edit panel.

## Not in scope / unchanged

- Never public. Route bounces non-admins, like `/library`. No public manifest.
- No server, no new service dependency apart from the optional Arweave upload.

## Unverified

- Arweave and Turbo prices come from web search; several sources were marketing pages and disagree.
- Turbo free threshold (100 KiB vs 500 KiB) and card-payment terms not checked against live docs.
- Not confirmed that Cloudflare Pages deploys stay within limits at thousands of files.
- No code written; the binary commit path is untested.

## Open decisions

1. Repo vs Arweave for display copies at 25 GB scale.
2. Curation: all 25 GB, or a subset.
3. Arweave payment: card via Turbo vs AR tokens.
4. Whether faces/people names in the index are acceptable under a 2095 seal (they are encrypted, but permanent).

---

## Revision (same day, after the operator's answers and a read of the VG galleries)

**Decisions:** curate down; display copies go to Arweave too; start local-only, and *curation = promoting a
photo from the local library into the tlocked Arweave tier*. Photos stay private until the 2095 seal opens.

### Tiers, revised

| Tier | Where | Contents |
|---|---|---|
| Local library | operator's disk (staging; format TBD, see Open) | everything, uncurated; free |
| Sealed (promoted) | Arweave, encrypted | original + ~2000 px display copy, one file each |
| Browse | repo, encrypted | tiny thumbs (~10–20 KB), encrypted index with Arweave ids |

Thumbs stay in the repo so the timeline opens instantly without a gateway; 5k thumbs ≈ 50–100 MB. Display copies
on Arweave add ~0.4 MB/photo to the bill (≈$8–13 per 1,000 photos at the ~$21–33/GiB figures above, unverified).
The repo no longer carries display files, so the 1 GB concern from the first draft goes away.

### What the VG galleries teach (`veritable-games/site`, `lib/projects/gallery-*.ts`)

Reuse the ideas, not the code: VG is Postgres + server queries; this is a client-side filter over a decrypted index.

- **Three dates, strict precedence: `manual` > `metadata` (EXIF, immutable once set) > fallback.** `date_provenance`
  with `unknown` as the honest default. File mtime is *not* a capture date. Matches our `dateSource`; adopt the
  precedence and make the metadata date write-once.
- **VG's EXIF extraction silently never worked** for months (every "capture date" was an mtime). Found only by
  measuring production. For us: test the extractor against real files from the 25 GB before trusting any date, and
  assert on a sample that recovered dates are not later than the file's mtime.
- **`content_hash` (SHA-256) for dedupe** — VG added it after an audit had to guess by (size, w, h). We hash from day one.
- **Tags: tri-state filter** (off / include / exclude; shift-click cycles; include = AND). Plus **`hidden_by_default`
  per tag** — useful here for e.g. screenshots/receipts that should not clutter the timeline until asked for.
- **Albums** with exclusive membership and manual ordering; a **sort that dissolves albums** (by dimensions) to spot duplicates.
- **Per-asset text fields:** `title`, `description`, `author` (who took it, for other people's photos), `source_url`.
  Yes: you can add text to any photo. Short `caption` and `title` live in the index; a longer markdown `note` too
  (cap ~4 KB; larger goes to its own encrypted entry).
- **Grid shows a derived thumb; lightbox shows the original.** Same split as ours.
- **VG's own gallery-protection plan** (soft-delete trash, content hash, integrity check, offsite) was written after
  a near-loss. Here: no hard delete of a promoted photo (Arweave is permanent anyway), an integrity check that every
  index entry's Arweave id resolves, and a local trash for un-promoted deletes.

### Whole-site long-term preservation (researched; sources are largely promotional, verify before paying)

- **Arweave permaweb deploy**: `permaweb-deploy` / `@ar.io/deploy` upload the `build/` folder, create a manifest, and
  can point an ArNS name at it. A 5–10 MB static site costs well under a dollar-scale amount by one ar.io guide.
  It is a frozen snapshot, so deploy dated versions. The admin write path will not work there; that is fine for an archive.
- **ArNS name**: can be permabought (price = fee + 20 years of annual fee, demand-scaled; short names are auctioned).
  Check live price. Nobody can pay for a DNS domain beyond ~10 years, so `cwcorella.com` itself cannot be prepaid for a
  century; the manifest transaction id is the durable address, an ArNS name is a friendlier alias.
- **Independent copies** (OAIS-style redundancy): Arweave, the GitHub repo, the Cloudflare site, `archive.zip`, a local
  cold copy (+ M-DISC), and the Internet Archive for the public pages. Crawl-based archive helps the "someone scrapes it" chance.
- **Make 2095 survivable:** ship the decryptor with the capsule (dependency-free HTML/JS page + a plain-text format spec,
  as `archive.zip`'s README already starts to do). The seal depends on drand's network still serving the round in 2095;
  that is a single dependency worth a second sealed copy or a documented fallback. Prefer boring formats (JPEG/WebP,
  JSON); keep the index schema versioned (`v`).

### Open decisions (updated)

1. ~~Local staging format~~ **Decided 2026-11-29: plain folder on disk + sidecar JSON per photo, read by a small local tool** (EXIF, SHA-256, tags, text). No browser storage.
2. Curation target size (sets the Arweave bill).
3. Pay with card via Turbo vs AR tokens.
4. People names in the index under a 2095 seal.

---

## Built 2026-11-29: the promote step (`scripts/photos/`)

`promote.mjs promote|sync|verify`, with `seal.mjs` (crypto), `uploader.mjs` (dry / Turbo), `store.mjs`, `lib.mjs`.
The key is read from stdin, never argv. Default uploader is `dry` (a local outbox, nothing leaves the machine).

- **Blob format `CWP1`** (documented in `seal.mjs`): magic, mode, salt, IV, AES-256-GCM ciphertext; the header is
  authenticated data. Passphrase mode derives the key once per run (200k PBKDF2 per file would take hours); the salt is in
  each blob. `seal.mjs` uses only `globalThis.crypto`, so the future browser viewer imports the same file.
- **Index shards** `static/docs/private/photos/index-<year|undated>.enc` are ordinary `EncryptedDoc` JSON, so
  `adminState.decryptContent` opens them (pinned by `src/lib/admin/photoSeal.test.ts`). Thumbs go to
  `photos/t/<id>.bin` (not `.enc`, so `archive.zip` excludes them as decided).
- **Per photo:** original sealed byte-for-byte (EXIF kept, preservation copy) + 2000 px WebP display copy (EXIF stripped,
  rotation baked in) -> uploader; 360 px WebP thumb -> repo. Both uploads must succeed before anything is recorded.
- **Idempotent and cheap to re-run:** sidecar `sealed` block records the ids; byte-identical files share an id and are
  uploaded once; `sync` republishes edited tags/text/dates to the index (and re-files a photo into the right year shard)
  without touching Arweave; `verify` fetches, decrypts and hash-checks every original.
- **Turbo path is UNVERIFIED.** Written from the SDK's type definitions; no funds were spent, no network upload was run.
  Needs `npm i --no-save @ardrive/turbo-sdk` and `ARWEAVE_WALLET`. It prints the cost and refuses to upload without `--yes`.
- **Known gaps:** display copies drop the embedded colour profile (wide-gamut phone photos may shift slightly); video is
  not handled; the viewer page (`/photos`) is not built; Arweave data-item tags are public, so only `App-Name` and
  `Content-Type` are ever set; photo ids are a prefix of the original's SHA-256 (confirmable by someone who already has the file).

---

## Built 2026-11-29: the `/photos` viewer

`src/routes/photos/+page.svelte`, `src/lib/photos/{photosLogic.ts,photoState.svelte.ts,seal.mjs}`,
`src/lib/components/PhotoThumb.svelte`; nav entry `photos` (admin-only, `adminLocked`, in `nav.json`).
`seal.mjs` moved from `scripts/photos/` to `src/lib/photos/` so the page and the tool share one copy.

- **Read-only.** Edit text, tags and dates in the local library (`photos.mjs set`), then `promote.mjs sync`.
  Editing from the browser would make the page and the local sidecars two sources of truth.
- **Loading:** `promote` now also writes a sealed `photos/manifest.enc` (a static host cannot list a directory); the page
  reads it, then every year shard, decrypts with `adminState`'s key, and lazily decrypts thumbs near the viewport (6 at a time).
- **Timeline:** year -> month sections, newest-first toggle, year-jump chips with counts; year-only photos sit in
  "<year> · month unknown", never invented into January; undated photos form the last section.
- **Filters:** order-free text search over title/caption/note/place/people/tags/album/file name; tri-state tags
  (tap: include, again: exclude, again: off); people (AND); album; from/to year; favourites; undated-only.
  VG's per-tag "hidden by default" is not built.
- **Lightbox:** walks the filtered list in timeline order (arrows / buttons / Esc); shows the thumb at once, then the display
  copy fetched from Arweave gateways (`arweave.net`, then `ar-io.net`); full metadata with date provenance; tags click through to
  the filter; "download original" decrypts the original and checks it against the recorded SHA-256.
- **Verified** (production build, headless Chrome, 28 synthetic photos, display blobs served by a Playwright route standing in
  for a gateway): grid and thumbs, search, tag include/exclude/off, year filter, lightbox open/step/close, original
  download, wrong key message, non-admin redirect, phone and desktop layouts. The browser test caught an effect that re-fetched
  the image in a loop (it read what it wrote), and a lightbox hidden under the nav bar; both fixed.
- **NOT verified:** a real Arweave gateway (CORS, speed, availability); real photos; thousands of photos (no scale test of
  rendering or memory); Safari/Firefox; the page against a live deploy. `dry:` ids (test runs) show "never uploaded".

---

## Revision 2026-11-29 (later): drag-and-drop, the private container, infinite scroll

**The operator's call:** photos are dropped on `/photos` and go to a **private container, at full quality, not the repo**.
Promotion to Arweave (seal with the key, timelock) is a separate later act. Container = a service on the workstation
(chosen over browser storage and a desktop-only folder). This extends the `/library` exception; recorded in `CLAUDE.md`.

**Tiers now:** container (everything dropped; editable; private) -> promoted (sealed, on Arweave, in the repo's sealed index).
The local-folder tool (`scripts/photos/photos.mjs`, `promote.mjs`) stays as a CLI route to the sealed capsule.

**Backend** (`library-api`, `backend/api/photos.py`, tests `tests/test_api_photos.py`, 16): `POST /photos` (raw body, streams to
disk, SHA-256 identity, duplicates are no-ops, ImageMagick thumb 360 px + display 2000 px, raw EXIF stored via exiftool),
`GET /photos`, `GET /photos/{id}/thumb|display|original`, `PUT /photos/{id}` (text, tags, people, album, place, manual date),
`POST /photos/{id}/trash|restore`, `PUT /photos/{id}/promoted`. Originals are never modified; nothing is hard-deleted. Dates are NOT
resolved server-side: the page applies the one rule (`src/lib/photos/lib.mjs`). No `python-multipart` (not in the live venv).

**Frontend:** drop a file or a whole folder (or tap to choose); queue of 3 concurrent uploads with progress, retry, and
"already there" for duplicates; each stored photo appears at once; edit title/caption/note/tags/people/album/place/date/author/source
in the lightbox; trash (soft). Timeline renders in chunks of 160 with an IntersectionObserver sentinel; jump-to-year renders the
year first. Lessons from VG's `FileQueueManager`/`UploadProcessor` (queue, concurrency, retry) and its paginated list.

**Verified** (real backend on a throwaway data dir + built site + headless Chrome): upload via picker and via window drop, queue
summary, duplicates, rejected file type, persistence across reload, bad-date refusal, save/regroup, tag filter, trash, no-token and
un-upgraded-service messages, 237-photo scroll (160 rendered first, only near-screen thumbs fetched), jump-to-year, CORS preflight.
Found and fixed: a re-drop being silently ignored; jump-to-year landing 10,000 px away (content-visibility estimates).

**NOT verified:** the live service (not deployed yet at the time of writing); HEIC/RAW uploads through the browser; real photos;
multi-GB uploads and phone upload on a flaky connection (no resume: a failed upload restarts); Safari/Firefox; promoting from the
container to Arweave (not built); concurrent uploads of the same new photo from two tabs (the lock covers it, untested).

---

## Built 2026-11-29: the promote button (container -> sealed capsule)

In the lightbox, a container photo that is not yet on Arweave has **promote to arweave**. It opens a panel that fetches the
cost first and uploads nothing until confirmed: sealed sizes, cost in dollars and credits, Turbo balance, a plain statement that it
is permanent, public ciphertext, and opens to everyone on 2095-02-13.

**Where the upload runs (the operator's call, 2026-11-29): the workstation service, not the browser.** Adding the Turbo SDK to the
site pulled in the Ethereum and Solana stacks: `npm audit` went 6 -> 30 (3 critical, 8 high, all in elliptic-curve code Arweave's RSA
signing never touches). It lives instead in `library-api/tools/arweave` with the wallet on the server; the browser never holds a wallet.

**Flow** (`src/lib/photos/promote.ts`, dependencies injected so it is tested with fakes):
fetch original/display/thumb from the container -> check the original's SHA-256 -> seal all three in the browser (CWP1) ->
`POST /photos/{id}/arweave/original|display` (service uploads, returns the Arweave id) -> read the manifest and the year's shard
**from the repo via the GitHub API** (the deployed site lags a push) -> merge -> commit thumb + shard + manifest in one commit ->
`PUT /photos/{id}/promoted`. The container is told last.

**Safety properties, each pinned by a test and a mutation check:** the service refuses non-CWP1 bodies before the tool runs (a
plaintext photo can never reach a permanent public network); uploads are recorded per (photo, kind) so any retry returns the same
id and spends nothing; an index that cannot be opened with the current key is never overwritten; a damaged container copy is never
uploaded; nothing is recorded until both uploads succeed; a failure at any later step is retryable.

**Real price, measured against Turbo's live API with a throwaway wallet (no upload): $44.88 per GiB** (13,390,345,263,646 winc), so a
5 MB photo with its viewing copy is about $0.24 and all 25 GB would be roughly $1,100. This replaces the earlier $21-33 estimate from
web searches. Curation matters.

**Verified:** 11 service tests (+16 earlier), 12 promote-flow tests + 4 helper tests, 3 GitHub-client tests (binary, >1 MB raw read);
end to end in headless Chrome against the real service with a stand-in for only the final Turbo call and a recording GitHub mock:
31 checks, including decrypting every committed file with the key (thumb is a real WebP, shard has the record and Arweave ids, no
title/tag/file name readable), the second photo joining the shard, wrong-key refusal with a free retry, wallet-not-set-up,
insufficient-credits and missing-token messages. The Node tool's `price` and `status` were run against the real Turbo network.

**NOT verified:** an actual upload to Arweave (no funds were spent: `upload` is only exercised through the stand-in); that a
promoted file is retrievable from a gateway; the live deployment (server code is pushed, **not deployed**: it needs `npm install` in
`tools/arweave`, a funded wallet, and two env vars); HEIC/RAW photos through promote; very large originals in browser memory; two
promotions at once from two tabs (each rewrites the same shard from the repo; the last commit would win).
