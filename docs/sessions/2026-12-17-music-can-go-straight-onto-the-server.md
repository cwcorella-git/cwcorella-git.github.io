# 2026-12-17 — music: it can go straight onto the server

Operator: add the card's MUSIC folder to `/music` directly on the server, not through the site. Planning only
so far; nothing imported.

| # | item | state |
|---|---|---|
| 1 | Baseline feature check of the `/music` frontend and player (Sonnet agent) | **in progress** — report goes to `docs/music-player-baseline.md` |
| 2 | Server-side bulk import of MUSIC into the music container | **proposed** — not started |
| 22 | Verify the card backup, trace the 18-track gap (section 11) | **done** — `5be39a1` (names and sizes only, no hashes) |
| 23 | Hash the 18 skipped tracks; second copy of music off `/data`; check Srsly Wrong / Jacob Geller transcripts are in the library | **proposed** — card stays unwiped until done |
| 24 | Skeleton placeholders for media, links, journals, papers, library (section 12) | **done** — `c9481ec` (built and tested; never seen on a screen) |
| 25 | Spec: merge saved-links into the public Links tab, deep entries only (section 13) | **done** — `1402c0c` (spec only, nothing built) |
| 26 | Links merge. Done: survey, stars `c844fa4`, 55 published `b1ad9cd`, A5 dropped (the nav tab already has the page toggle), sealed project assignments `1b81eab`, A7 needed no merge, 18 overlaps taken off the Links tab `7de8b4d` (458 items), saved-links deprecated (`76c2d84` there). Not seen on a screen | **done, unverified** |
| 27 | Open questions answered: sealed file for assignments, stars only, 12 gated entries stay private, 139 gamedev entries merge into assets | **done** — `fe8d87f` |
| 28 | Card ejected (sudo detach; udisks refused). Unwiped, contents untouched | **done** |

## 1. The frontend needs nothing to be populated

`/music` lists whatever the service's `photos.db` for music holds; the page reads tags from it. So importing
through the same ingest (`photos.ingest(..., audio=True)`, or `POST /music` on `10.0.1.1:8088`) is enough.
Identity is sha256, so files already uploaded are not stored twice. Read from code, not yet tried.

## 2. Disk space is the constraint

Source: laptop `/media/user/3961-3235/MUSIC` (read-only to agents), about 53 GB:

| folder | size | files |
|---|---|---|
| Mixes & Playlists | 31 GB | 355 mp3, 1 `.part` (incomplete download) |
| Albums | 13 GB | 270 mp3 |
| Singles | 4.4 GB | 839 mp3, 6 wav, 2 wma, 2 m4a |
| Soundtracks | 2.9 GB | 45 mp3 |
| added | 1.2 GB | 57 mp3 (probably the ones already uploaded; not checked) |
| Spoken Word | 604 MB | 11 mp3 |

Workstation `/` has 78 GB free (83% used); the music container is under `/home/user/music-container` on it and
holds 2.9 GB. All of MUSIC would leave about 25 GB free. `/data` (HDD) has room but the photo module avoids it:
cold reads time out. `wma` is not an accepted type.


## 10. The grouped list was the wrong default, and the lightbox corner was a missing picture (2026-12-18)

Shipped step 5 (artist and album headings on every track) looked fine in tests and was wasteful on the operator's own
screenshots: a "NO ALBUM" heading and an artist heading over a single track cost three rows for one. Checked how
Spotify, Apple Music, foobar2000 and MusicBee do it: one dense table, sorted by column, grouping optional. So
`listTracks(entries, sort, group)` in `photosLogic.ts` is now the music list: no grouping by default, sorted artist,
album, track; sort menu (artist, title, album, longest, newest); group menu (none, artist, album). Rows are one line on
wide screens (title | artist | album), two on a phone. `groupAlbums` is kept (its tests still use it) but unused by the page.
The lightbox info sat in the top-left corner for music because sound has no picture, so the aside was the only item in a
row layout. It is now a bordered card, centred when there is no picture, with label/value rows. One shared component, so
every tab got it. "Newest" sorts by the file's date, which may be the upload time.

## 11. The card is not yet safe to wipe: the music has one copy besides it (2026-12-19)

Asked "did we copy everything off the card?". The session docs held one pointer line and no account, so this is it.

- **Backup:** `/data/card-backup/files`, 141 GB, 6,461 files: `added` 23 GB, `VIDEOS` 65 GB, `PODCASTS` 36 GB (one show,
  390 mp3 and 1 wav), `GAMING` 19 GB, plus the 5 non-audio files from `MUSIC`. Copied by `copy.sh` (rsync, size-only),
  finished 2026-12-18 07:52. It deliberately leaves out the `MUSIC` audio.
- **Verified 2026-12-19, card mounted read-only then unmounted:** a dry-run rsync of everything except `MUSIC` audio
  against the backup listed zero differences. Names and sizes only, no checksums.
- **Music:** 1,587 audio files (54.7 GB) on the card, 1,569 rows in the container (52 GB). 2 are wma, stored converted
  under another name. The other 18 (17 mp3, 1 wav) have no row under the same name and size, but every one has a row
  of the same size under a different name. The container keys on sha256, so these are almost certainly duplicate
  content skipped on purpose. **Not hashed**, so "almost certainly" stands. The 17 files over 400 MB are all in.
- **Single copy:** the music container lives on `/data`, as does the backup. The card is the only second copy of the
  music, and nothing is offsite.
- **Operator's note:** the card also holds podcasts (Srsly Wrong) and Jacob Geller material, and the operator expects
  transcripts for them to be in the library already. **Not checked.**

## 12. The loading jolt was text swapping for content (2026-12-19)

Believed: pages were slow. Found: most showed a line of text ("loading…", "decrypting index…") or nothing, then the
content popped in at a different height. Admin pages drew nothing at all until the stored login was restored. Added
one `Skeleton.svelte` (rows or tiles, shimmer, off under reduced motion) and used it on the media pages, links,
journals, papers and library, plus the pre-login gap on the media pages. `/`, `/feeds`, `/resources` are
prerendered and needed nothing. Tests 598 pass, build ok. NOT seen on a screen; heights may not match the real rows.
The music scroll/load delay (row 18) is separate and untouched.

## 13. The public Links tab is already the public slice of saved-links (2026-12-19)

Asked what it would take to make links as comprehensive as game assets. Assets has per-row type, store, summary,
cost, licence, rating, images, families, detail records; links is title, tags, notes. Operator chose the public tab
(`/resources` links), to fold saved-links into it and retire saved-links. A Sonnet agent surveyed (read-only): the
catalogue has 1,158 entries, not the 909 its CLAUDE.md says; the tab's 421 items are exactly its `public:true`
slice; there is no star field and no project-assignment field anywhere. Operator decisions: deep entries only; the
admin panel's `resources` tab is the only public/private toggle; civic-reno and personal links go to an uncommitted
file in rstu-connect (`data/saved-links-civic-personal.md`, 55 entries, untracked, real content, never commit);
stars replace rating where they exist. Spec: `docs/superpowers/specs/2026-12-19-links-tab-merge.md`.

## Open

Never seen on a screen: the flat list and its menus, the lightbox card (desktop and phone), the queue panel, select mode,
group play buttons, header and collection chips. Never played: any imported track. Scroll delay not measured, only made
cheaper. Collections are all tags except `mix` and `single`; a `c:` prefix is the fallback if genre chips clutter.
`npm run check` has 3 old errors in `custom-tags.mjs`. Rows 10 and 11 still stand.

## Resume here

Nothing running; both deploys finished green (the lightbox one took 16m45s against the usual 1m, cause unknown). Last
code commit `43a4524`. Next: look at live `/music` on a phone (list, sort and group menus, lightbox card), play one big
mp3 and one normal track (row 10), then rows 21, 17, 18. Coldstore drive still locked. Real file names live only in
`/data/card-backup` (keep out of git).

Card, 2026-12-19: do not wipe it. Needs (a) the 18 duplicates confirmed by hash, (b) a second copy of the music
container on a disk other than `/data`, (c) the transcript question answered. Card is unmounted, still in the reader.

Card (added 2026-12-19): in the USB reader as `/dev/sdc1`, unmounted. To read: `sudo mount -o ro /dev/sdc1 /mnt/card`,
read with `sudo`, then `sudo umount /mnt/card`. Next if asked: row 23. The card file list used for the trace lived in
the scratchpad only (real file names), so it is not in git. The table above lists only some rows; sections 10 and 11
and Open are the fuller record.

Links merge (added 2026-12-19): spec pushed as `1402c0c`, nothing built, no entries flipped public. Open before row 26:
where project assignments are stored and kept private on a public tab; what sentiment means for non-GitHub items;
the 2 credentialed URLs and 10 private catalogue entries need a human look. The untracked file in
`~/Projects/rstu-connect/data/` is at risk from a `git add -A` there. Skeletons (`c9481ec`) are owed a look on a phone.

## 14. The deep slice is already published: the merge adds 55, not 500 (2026-12-19)

Believed: deep-only publishing would add a few hundred entries. Measured (read-only, `selectPublic` on a copy with `public` forced true): of 513 deep entries 421 are already public; 55 more pass every gate; 37 are refused (23 personal cluster, 10 private, 4 duplicate); none of the 55 is a GitHub repo. The 607 catalogue-only GitHub repos are light entries, so stars will show on few rows unless light GitHub repos become eligible. That is the operator's call, asked, not answered.

Built: optional `stars`/`starsAt` on `Resource`, `formatStars`, exporter passes a whole-number `stars` and `stars_at` through, row shows `★ 1.2k`. `c844fa4`; 600 tests pass; `npm run check` unchanged (3 old errors, 1 warning). No catalogue entry has stars yet, so nothing visible changed. Not seen on a screen.

## Resume here (links merge, after the 2026-12-19 plan)
Next: plan Part A step 3, fetch GitHub stars in `~/Projects/apps/saved-links` (cache file, rate limited, `stars` and `stars_at` on the entry), then publish the 55 in ONE export (`mark_public.py`, `node scripts/export-public-links.mjs --confirm`, read the diff stat first; public push is irreversible). Then steps 5 to 8 and Part B (card) and Part C (phone check). Nothing is running; `main` is at `c844fa4` plus this doc. The `rstu-connect` untracked file stays uncommitted.


## 15. Update after the plan was re-approved (2026-12-19)

- Operator rulings: deep only for now (light GitHub repos not eligible); saved-links is to be deprecated, cwcorella is the only home.
- Stars: `fetch_stars.py` in saved-links (commit `f99b669`, private repo) fetched 14 of the 15 deep GitHub entries; one failed, cause not looked at.
- Published 55 more deep links in one export, refused 0: 476 items, 14 with stars. Pushed `b1ad9cd`. 600 tests and the build pass; `npm run check` not rerun.
- NOT verified: nothing seen on a screen, including the star count on a row.
- The card was ejected at the operator's request. Part B checks on it need it plugged back in; mount read-only.

## Resume here (after step 4)

Next: Part A step 5, the admin panel `resources` public/private toggle in `AdminPanel.svelte`. Then 6 (sealed assignments), 7 (gamedev merge into `assets-index.json`), 8 (retire saved-links; ask before deleting `/links` or `links-index.enc`), then Part B and C per the plan file. The untracked `rstu-connect/data/saved-links-civic-personal.md` must never be committed.

## 16. The toggle already existed, and the merge was already merged (2026-12-19)

- **Believed:** the admin panel needs a per-link `resources` switch (A5). **Found:** the panel's `nav` tab already switches the `resources` page between public and admin (now `admin`); the operator confirmed that is the toggle. A5 dropped; spec corrected.
- **Believed:** 139 gamedev entries must be merged into the assets tab. **Found:** all 142 asset-index records sourced from saved-links are already among the 1,508 assets rows (0 missing). 18 of them were also public Links rows; the operator chose to take them off Links. Exported again: 458 items.
- **A6 built:** `src/lib/resources/assignments.ts` (pure, 6 tests), `assignmentsStore.svelte.ts`, and an admin-only project filter and `+ project` control on the Links tab. The sealed file `static/docs/private/resource-assignments.enc` does not exist until the first assignment is saved. The public data carries none of it.
- **A8 is partial on purpose:** saved-links CLAUDE.md now says deprecated and points at the site. The repo stays as the archive and exporter source, because 700 non-public entries (light, private, civic, personal) exist only there. Full retirement needs a sealed copy of them on the site. Not built; operator's call.
- Checks: 606 tests pass, build passes, `npm run check` shows only the 3 old errors and 1 old warning. The `nav` `resources` item is still `admin`, so visitors do not see the 458 links yet.
- **Never verified:** any of this on a screen (the project control, the 458 rows, stars, skeletons, flat list, lightbox card), and the deploys of `1b81eab` and `7de8b4d`.

## Resume here (after step 8)

Next: Part B, the card checks (operator plugs the card in; `sudo mount -o ro /dev/sdc1 /mnt/card`). Then Part C, the operator's phone check. Open for the operator: make the `resources` nav item public; a sealed copy of the non-public catalogue so saved-links can be fully retired. The `rstu-connect` civic/personal file stays untracked.

## 17. Interface pass: the Links tab copied the assets tab, and two admin asks (2026-12-19)

- **Links tab rebuilt** (`56cc49b`, `77e14a7`): new `LinksTab.svelte` in the assets tab's shape. Filters down the side (topic, kind, license, cost, self-hostable, sort Topic / Name / Stars), a card grid, a detail dialog, load-more. Stars show as a badge on the card. Pure logic added to `resourcesLogic.ts` (`sortResources`, `facetOf`, `plain`, optional `kind/license/cost` on `Filter`), 4 new tests. The admin project filter and `+ project` control moved into the dialog and sidebar. **The jump rail was dropped**; the topic filter and grouped headings stand in for it.
- **Hide home text panel** (`e0c3a78`): a button on the look tab, per browser (`cwc-home-hidden`), admin-only effect; visitors always see the panel. It hides the "+ home" pill too, and the edit button with it. A site-wide version (published through the panel) was offered, not built.
- **Floating notes** (`8647426`): the look tab has `floating notes: edit (N)`, opening a list where each note can be edited or deleted (`thoughtsState.edit/remove/manage`). A draft now replaces the deployed file on load instead of merging, so a deleted note is not revived. The floater was at z-index 40, over the panels; now 0 (above the garden, below panels) and only on `/`.
- Checks each time: 610 tests, build, `npm run check` only the old 3 errors and 1 warning. The Links tab was rendered once in Chrome at desktop and phone widths (no page errors) before the badge change.
- **Never verified:** the star badge and topic counts rendered; the hide switch; the notes editor and the floater's new layering, on any screen; the admin project control; the deploys of all three commits. The `resources` nav item is still `admin`.

## Resume here (after the interface pass)

Next, unchanged: Part B card checks (operator plugs the card in; `sudo mount -o ro /dev/sdc1 /mnt/card`), then Part C, the operator's phone check, now including the Links tab, the hide switch and the notes editor. Operator's calls: make `resources` public; sealed copy of the non-public catalogue; site-wide hide for the home panel; floaters on other pages. Preview servers I started were stopped. The `rstu-connect` civic/personal file stays untracked.
