# 2026-12-12 — cwcorella's journals were a March copy, and matching them did not need the key

The operator wanted cwcorella.com and veritablegames.com to share one journal collection, with some entries only on
cwcorella. cwcorella had 222 encrypted files, last changed 2026-03-24; VG's `wiki.notes` had 1,373 live journals.
Design and the operator's decisions: [`../superpowers/specs/2026-12-12-shared-journals.md`](../superpowers/specs/2026-12-12-shared-journals.md).
Same day, unrelated arc: [`2026-12-12-a-hidden-tag-could-only-be-seen-alone.md`](2026-12-12-a-hidden-tag-could-only-be-seen-alone.md).

| # | item | state |
|---|---|---|
| 1 | Read-only key-based comparison script, then an ops-panel button for it | **removed** — superseded by row 4; `6928880`, operations `fc1378b` / `7f4ce4d` |
| 2 | Filename-only match of the 222 against VG | **done** — report in `~/.cache/journal-compare/rough-match.md` |
| 3 | Design | **done** — `56a92e7` |
| 4 | VG journals listed and read on `/journals`; old identical copies hidden | **done, deployed** — `f142b8c`, library-api `720134b` |
| 5 | Create, edit, trash, move both ways | **done, deployed** — `36d69a0`, library-api `cc80172`, `e64631a` (CORS) |
| 6 | Encrypted snapshot, daily job, offline and 2095 reading | **done, deployed, no snapshot written yet** — `36d69a0` |
| 7 | Daily ops check on the snapshot timer | **done** — operations `7d370ef`, `ops/check-journal-snapshot.sh` |
| 8 | Reconcile `/data/library-api` with GitHub | **proposed** — see section 5 |
| 9 | `/home/user/CLAUDE.md` still says VG journals are `wiki.journals` | **proposed** — the table is `wiki.notes` |

## 1. The filenames carried enough to match without the key

Each journal's filename was generated from its three most frequent nouns. Regenerating those from VG's notes matched
156 on the same words in the same order and 36 among a note's top six; 30 were unresolved. It shows topics line up,
not that text is identical. The exact comparison now happens in the browser on first load, by hashing each old entry's
words against VG's. It also means **the public filenames leak each journal's topic**; snapshot filenames are random.

## 2. A button that needs typing is not a button

The comparison script needed the content key on stdin; panel scripts get `/dev/null`, so the wrapper asked on the
job's terminal. The operator drives from a phone and can only approve. It was removed. What worked instead: put the
work where the key already is (the browser), and give the workstation a key that can only write (RSA public key; the
private half sits in the repo under the content key).

## 3. The snapshot holds 25 notes back

A dry run on the real database: 1,348 would be written, 25 held as looking like they hold a password or key, about
18 MB of repo. The operator chose to publish everything, ChatGPT and References included; a hold is one tap on the
page (include / keep out). The scan is pattern matching and can miss things, and published ciphertext cannot be
withdrawn. The repo is public and the content key is time-locked to 2095.

## 4. `main` now moves on its own

`journal-snapshot.timer` (user unit on the workstation, daily) commits to this repo from its own clone,
`~/.local/share/journal-snapshot/repo`, never from a working tree. Pull before pushing. Its push is not forced; the
browser's `commitFiles` is forced, so a browser commit can overwrite a job commit made in the same seconds. The job
checks its files exist and rewrites them on the next run.

## 5. library-api on the workstation is behind, and not by this session's doing

`/data/library-api` was 44 commits behind GitHub before this work, with another session's uncommitted and untracked
files blocking a fast-forward (`tools/library-inventory/convert-long.py` differs from GitHub; the others compared
identical). Only `backend/api/{app,db,journals}.py` were copied in, matching GitHub, so they show as modified or
untracked there and can be discarded before a pull. The Postgres role `cwc_journals` and its password file
`/data/library-api/journals.env` (ignored via `.git/info/exclude` and `.gitignore`) are new. Grants:
`deploy/vg-journals-grant.sql`, `vg-journals-grant-write.sql`.

## 6. Two things said in chat that were wrong

- "Every save would have been blocked" by the CORS header list. Starlette always allows `Content-Type`; the added
  line is redundant and its commit message overstates it.
- The first filename match reported 219 of 222 unmatched. The SQL had failed and VG's side was empty.

## Open

- **Verified:** 526 tests pass, 1 skipped; library-api journal and auth tests pass. Create, edit and trash ran against
  the real database and were rolled back; a stale save and a DELETE are refused. A phone-sized Chrome run with mocked
  GitHub and library-api covered key creation, the job, a held note, edit, conflict, create, both moves, trash and
  offline reading. Both site deploys succeeded; the timer's service ran once and reported "waiting".
- **Never verified:** anything with the operator's own key, token or journals in a browser; the first key creation
  against real GitHub; a real snapshot commit and push by the job; a save through the live API from the site; the
  2095 view of the snapshot; a passphrase-mode first load's duration on a phone; `to VG` with a real entry.
- "Keep here" gives a moved journal a noun-word filename, which is what the list shows. Its title shows on opening.
- Old copies hidden on one device can reappear on another after the VG note is edited.
- `npm run check` still reports the 3 errors in `custom-tags.mjs`.

## Resume here

No row is in progress and nothing is running in the background. **Next step is the operator's:** open
`cwcorella.com/journals` in admin mode once, which creates `static/docs/private/vg/{public.json,private.enc}`.

- The job next fires 2026-12-13 about 00:00 UTC. After it: `journalctl --user -u journal-snapshot -n 10` should say
  `pushed`, and the page should then list about 25 held notes. To run it at once:
  `systemctl --user start journal-snapshot.service`.
- If the operator had not opened the page by then it logs "waiting" and tries the next day.
- `main` was at `36d69a0` plus this doc. Push with
  `git -c credential.helper='!gh auth git-credential' push https://github.com/cwcorella-git/cwcorella-git.github.io.git main`.
