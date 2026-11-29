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
