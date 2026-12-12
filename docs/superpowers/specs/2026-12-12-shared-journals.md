# Journals shared with Veritable Games (built 2026-12-12)

2026-12-12. cwcorella's 222 journals last changed 2026-03; VG's `wiki.notes` (`kind='journal'`) holds 1,373 live.

## Decided by the operator

- VG is master. cwcorella reads and edits it through the workstation, with an encrypted snapshot in this repo.
- cwcorella-only journals live only in this repo, never in VG's database.
- The snapshot takes **everything**, ChatGPT and References included (told: published repo, key opens 2095).
- All private. No per-journal publishing yet (leave room for it).
- Recordings are out for now.
- Every category shows; filters only (category, shared / cwcorella-only).
- The operator never types commands or keys into a terminal.

## Proposed (engineering choices, open to change)

### 1. Live access: library-api, not the VG site

New routes `/journals*` in library-api (list, read, create, save, trash, categories), operator token only.
The VG-server token must be refused. library-api gets its own Postgres role limited to `wiki.notes`
(select, insert, update) and `wiki.note_categories` / `wiki.note_collections` (select). No delete grant.

Why: the phone already holds the token and the CORS origin is already set. Going through VG's API would
need a new sign-in plus CORS and CSRF changes on the production site.

Cost: write rules are duplicated. Copy from `modules/workspace/api/journals/`:
`base_hash` conflict check inside the `UPDATE`, never blank a body without it, content stored untrimmed,
trash is `is_deleted`, `kind='journal'` in every statement, title sanitising. Language detection is not
copied: a save leaves `language` as it was, and a new note's is left null. Confirm VG tolerates that.

### 2. Snapshot: the workstation can write it but cannot read it

The browser makes a keypair once. Committed: the public key, and the private key encrypted with the
content key. A daily workstation job then encrypts changed journals to the public key (gzip, then
AES-GCM under a per-file key wrapped by the public key), commits and pushes. No secret on the server,
nothing typed. 2095 chain: capsule → content key → private key → journals. Update the archive README
and `build-archive.mjs` to match.

- Filenames are random, not title words. (Today's noun filenames show each journal's topic publicly.)
- The index (titles, categories, dates) is encrypted the same way.
- A local state file maps note id → filename and content hash, so unchanged notes are not rewritten.
- A journal trashed on VG leaves the index; git history still holds its ciphertext.
- **Secret scan before anything is encrypted.** A note that looks like it holds a password, token or key
  is held back and listed for a one-tap decision. Ciphertext in a public repo cannot be withdrawn.

### 3. The page

One list: shared and cwcorella-only, labelled, with the two filters. New journals default to shared.
Workstation down: shared journals are read-only from the snapshot, and the page says so.
Moving shared → cwcorella-only writes it to the repo and trashes it on VG; the reverse creates it on VG.

### 4. The existing 222, once

On first admin load the browser (which holds the key) compares each old journal's text with VG's.
Same text (ignoring formatting): marked superseded and hidden. Anything else stays visible as
cwcorella-only. Nothing is deleted. This is the exact comparison; no script or typing needed.

A filename-only estimate the same day found 156 strong and 36 likely matches, 30 unresolved
(`~/.cache/journal-compare/rough-match.md` on the workstation).

## As built (differences from the plan)

- Daily job: `journal-snapshot.timer`; units in `scripts/systemd/`.
- A note moved from VG to "only cwcorella" gets an ordinary noun-word filename like other local journals.
- Old copies found on VG stay hidden on that device even after the VG note is edited.

## Build order

1. Postgres role and library-api read routes, with tests (including the VG token being refused).
2. Page lists and reads shared journals; the one-time comparison. Read-only, so safe to use early.
3. Keypair, secret scan, snapshot job, offline fallback.
4. Writes: save, create, trash, move.
5. CLAUDE.md: record the third "no server" exception.

`scripts/compare-journals.mjs` was removed when step 2 shipped.
