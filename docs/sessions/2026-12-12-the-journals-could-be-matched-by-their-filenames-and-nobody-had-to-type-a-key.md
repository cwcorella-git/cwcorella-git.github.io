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
| 6 | Encrypted snapshot, daily job, offline and 2095 reading | **done, first snapshot written** — `36d69a0`, keys `df6d92a`, snapshot `d0adc3a` |
| 7 | Daily ops check on the snapshot timer | **done** — operations `7d370ef`, `ops/check-journal-snapshot.sh` |
| 8 | Reconcile `/data/library-api` with GitHub | **proposed** — see section 5 |
| 9 | `/home/user/CLAUDE.md` still says VG journals are `wiki.journals` | **proposed** — the table is `wiki.notes` |
| 10 | Tag the 25 flagged notes and list them first | **done, deployed** — `85540df` |
| 11 | Say what include / keep out do; trash button on held notes | **done, deployed** — `3a44b9a` |
| 12 | Rotate whatever in the flagged notes is still live, then edit it out | **operator's** — not started |
| 13 | Hide the held-back line on desktop | **done, deployed** — `4611796` |
| 14 | Compare each older journal with VG once, not on every load | **done, deployed** — `4fff0a8` |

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

## 7. The first real snapshot ran

The operator opened `/journals` (keys made), and the job was started by hand: 1,373 journals, 1,348 written, 25 held,
pushed, deployed. The 25 by what matched (a note can match several): password or key setting 19, API key 10, and one
each of private key, AWS key, password in a web address, Discord token, US social security number. These are pattern
hits; none was opened to see whether it is real or still live.

## 8. A held list folded away was not what was wanted

The held notes sat in a collapsed panel. They are now ordinary rows at the top of the list, tagged `secret? <kinds>`,
whatever the sort. A note the operator includes keeps its tag: the job now writes `reasons` onto that snapshot item.
The first version of the held rows dropped the trash button, so a flagged note could not be deleted from the list;
`3a44b9a` put it back. **×** on a VG row sets VG's trash flag; there is no bulk action. The include / keep out
explanation is a hover title, and a phone has no hover, so one line above the list says it too.

## 9. A saved result did not save the work

The operator asked why the comparison ran on every refresh. The fingerprints were cached, but keyed by each file's IV,
so every load fetched every older journal again just to learn it had not changed, with the progress line showing
throughout. The cache is now keyed by slug and only new slugs are read; old `slug iv` entries are carried over. The
tradeoff: an old copy edited later is not compared again and simply stays listed.

## 10. The held-back line was too much on desktop

Where there is a pointer (`@media (hover: hover)`) the line is hidden, because the buttons' hover text says the same.
Section 8 still holds for a phone. Desktop no longer shows the count of held notes.

## Open

- **Verified:** 526 tests pass, 1 skipped; library-api journal and auth tests pass. Create, edit and trash ran against
  the real database and were rolled back; a stale save and a DELETE are refused. A phone-sized Chrome run with mocked
  GitHub and library-api covered key creation, the job, a held note, edit, conflict, create, both moves, trash and
  offline reading (before `85540df` changed how held notes show). Key creation and the job's commit and push worked
  for real. `85540df` and `3a44b9a` build, type-check clean apart from the old 3 errors, and deployed.
- **Never verified:** the tagged rows, hover text or held-row buttons in any browser; include / keep out against real
  GitHub; a save or trash through the live API from the site; that VG's site hides a note trashed from here (inferred
  from `is_deleted`); the 2095 view; a passphrase-mode first load's duration on a phone; `to VG` with a real entry. `4611796` and `4fff0a8` were never looked at in a browser; that a second refresh is now
  quiet is shown by a unit test only.
- A tag stays until the next daily run after the value is edited out.
- "Keep here" gives a moved journal a noun-word filename, which is what the list shows. Its title shows on opening.
- Old copies hidden on one device can reappear on another after the VG note is edited.
- `npm run check` still reports the 3 errors in `custom-tags.mjs`.

## Resume here

No row is in progress and nothing is running in the background. **Next is the operator's** (row 12): reload
`cwcorella.com/journals`, open the tagged notes at the top, rotate what is live, then edit, include, keep out or trash.

- Choices take effect on the next daily run of `journal-snapshot.timer` (about 00:00 UTC), or at once with
  `systemctl --user start journal-snapshot.service`; `journalctl --user -u journal-snapshot -n 10` should say
  `pushed` (or `nothing changed`).
- `main` was at `4fff0a8` plus this doc, and the job commits to it on its own: pull before pushing, with
  `git -c credential.helper='!gh auth git-credential' <pull --rebase|push> https://github.com/cwcorella-git/cwcorella-git.github.io.git main`.
