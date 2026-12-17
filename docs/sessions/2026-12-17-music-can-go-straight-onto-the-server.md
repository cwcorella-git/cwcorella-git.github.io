# 2026-12-17 — music: it can go straight onto the server

Operator: add the card's MUSIC folder to `/music` directly on the server, not through the site. Planning only
so far; nothing imported.

| # | item | state |
|---|---|---|
| 1 | Baseline feature check of the `/music` frontend and player (Sonnet agent) | **in progress** — report goes to `docs/music-player-baseline.md` |
| 2 | Server-side bulk import of MUSIC into the music container | **proposed** — not started |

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

## Open

- Operator's call: everything on the SSD, part of it, or the container moved.
- Folder names (Albums, Singles, ...) are not stored by the music container today; check the report for how the
  page groups before deciding whether to carry them as tags or albums.
- Card reads over ssh have been slow and timed out: run copies in the background, resumably (rsync).

## Resume here

1. Read `docs/music-player-baseline.md` (agent `aa84d3fa3a2e3fa1b`, running at compaction; it does not commit —
   commit the report once checked for real track names). If the file is missing, the agent did not finish.
2. Then plan row 2 with the operator. Nothing else is running; no unlanded work.

**Player check finished (after the compact):** `docs/music-player-baseline.md`. It advises adding track, disc, date and album-artist tags on the server before any import, since tags are read once. Nothing imported.

**Storage moved (operator: music belongs on `/data`):** `/home/user/music-container` is now a symlink to `/data/music-container` (checksums matched, old copy removed, service `/livez` 200). Playback through the symlink not yet tried. 1.2 TB free there, so size no longer limits the import.

## 3. The import needed a page change as well as tags (after the second compact)

Operator: "yes, add the tags and import the whole folder".

| # | item | state |
|---|---|---|
| 1 | Baseline check of the player | **done** — `68ab0b2` |
| 2 | Music container on `/data`, symlinked | **done** — machine change, no commit |
| 3 | Keep track, disc, date, album-artist tags | **done** — library-api `9d885cd`, service restarted, `/livez` 200 |
| 4 | `/music` lists and plays by artist, album, disc, track | **done** — `698940d`, 585 tests, deploy succeeded |
| 5 | Copy MUSIC to `/data/music-staging`, import it | **in progress** — copy running; importer library-api `16bb2e1`, not yet run |
| 6 | Player bugs (stuck expired link, "play next" duplicate, row pause restarts) | **proposed** |
| 7 | ogg/opus durations; test real aac | **proposed** — none of those types on the card |

Stored tags alone would not have ordered anything: the page sorted audio by date and grouped it by month and
ignored the track number. On `/music` only, the year/month headings, the year jump bar and the newest/oldest
button are replaced or gone.

The "size is the constraint" framing in section 2 was wrong: it never considered `/data`, which the operator
pointed out. The photos container (24 GB) is still on the SSD, not moved.

## Open (current)

- Never verified: the new grouping on screen (unit test and build only); playback through the symlink; tag keys
  from real files after the restart; the page on a phone.
- Untagged tracks group under "unknown artist" / "no album". The importer keeps each file's folder path in
  `exif_json.SourcePath`, which the page does not read yet.
- Proposed earlier, not asked: import `added/Contracts` into papers.

## 4. Nothing scrolls behind the header now, so the window no longer scrolls

Operator, while the copy ran: no clear separation, content goes under the header. Choice offered; picked "content
stops below" over a solid or denser header.

| # | item | state |
|---|---|---|
| 8 | Page scrolls in a box below the header | **done** — `47ac32d`, 585 tests, deploy succeeded |

`.page-content` (`+layout.svelte`) is now the scroll container: absolute, top = measured nav height, **no z-index**
(a stacking context would trap overlays under the header). Consequences for anything written later:

- `window.scrollY`/`scrollTo` and `<svelte:window onscroll>` do nothing. Scroll `.page-content`.
- A lazy-load `IntersectionObserver` needs `root: el.closest('.page-content')` or its `rootMargin` is ignored.
- Sticky offsets and `scroll-margin-top` count from under the header (now 0.5rem, not 4rem).
- SvelteKit's scroll reset/restore only covers the window; the layout does it (`afterNavigate`, `snapshot`).
- A phone's address bar no longer hides on scroll (stated in the option the operator picked).

Checked: `/resources` scrolled, desktop and 390px widths, local build in Chrome. **Never checked:** signed-in pages
(`/music`, `/photos`, `/library`, `/journals`), back-button scroll restore, the year/letter jumps, overlay scroll
lock, a real phone.

## Resume here

(Updated after section 4. At 19:51 UTC the copy was alive and progressing: 210 of about 1587 files, 9.7 GB of about 52 GB, about 9 h after it started. Much slower than hoped; at that average it needs more than a day. Cause not diagnosed.)

Row 5. Background command `b9wdmexx1` in this session: rsync from
`laptop.tail770fc2.ts.net:/media/user/3961-3235/MUSIC/` (read-only) to `/data/music-staging/`, audio files only,
about 52 GB, slow (522 MB at the time of writing). Output:
`/tmp/claude-1000/-home-user-Projects-cwcorella-git-github-io/41405496-6242-489e-813f-90d3404e7103/tasks/b9wdmexx1.output`
ends in `COPY DONE`, a file count (expect about 1587) and a size. If it died, rerun the same rsync; it resumes:

    rsync -a --prune-empty-dirs --partial --include='*/' --include='*.[mM][pP]3' --include='*.[mM]4[aA]' \
      --include='*.[wW][aA][vV]' --include='*.[wW][mM][aA]' --include='*.[fF][lL][aA][cC]' --include='*.[oO][gG][gG]' \
      --include='*.[oO][pP][uU][sS]' --include='*.[aA][aA][cC]' --exclude='*' \
      laptop.tail770fc2.ts.net:/media/user/3961-3235/MUSIC/ /data/music-staging/

When it is done:

    /data/library-api/venv/bin/python /home/user/Projects/library-api/scripts/import_music.py

It moves staged files into the container (never the card's), converts the 2 wma to FLAC, skips anything trashed,
re-reads tags on every record, checksums the store and prints `RESULT` and `TAGS`. Failures go to
`/data/music-import-failed.txt` (real file names: keep it out of git). Then play a track through the API or ask
the operator to, and remove `/data/music-staging` once nothing failed. No unlanded work: site `47ac32d` is pushed and deployed.

**Copy stopped later on 2026-12-17 (operator).** It was limited by card reads: about 57 KB/s in a 20 s sample,
while the laptop link did about 30 MB/s. The laptop logs PCIe timeouts; whether that is the reader or the card is
not established. `b9wdmexx1` is stopped, 224 files are in staging, nothing imported. The operator is moving the card
to a USB reader or another machine; then check the mount path, test the read speed, and rerun the rsync above.

