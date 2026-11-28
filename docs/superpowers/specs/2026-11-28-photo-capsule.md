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
