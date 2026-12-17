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
| 5 | Copy MUSIC to `/data/music-staging`, import it | **blocked** — on the operator moving the card to a better reader; 224 of about 1587 files staged; importer library-api `16bb2e1` not run |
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

## 5. The slow copy was the card side, not the network

My first estimate (about 9 h for the whole folder) was wrong by far. After 10.5 h it had 224 files, 10.9 GB.
Laptop to workstation did about 30 MB/s on a 20 MB test; the laptop's `rsync` sat in disk wait, and a 20 s sample
of `mmcblk0` showed about 57 KB/s with the device fully busy. The laptop's journal has repeated PCIe timeouts on
`0000:00:1c.0`; that this is the card reader is inferred, and a failing card is not ruled out. A check that the
file count was rising would not have shown this: only a rate measurement did.

## Resume here

Row 5, waiting on the operator: they are moving the card (unmounted safely; nothing on the laptop held it open)
to a USB reader or another machine. **Nothing is running in the background** (`b9wdmexx1` stopped).

1. Find the mount path (it was `laptop.tail770fc2.ts.net:/media/user/3961-3235`). Card stays read-only to agents.
2. Before copying, measure the read rate (sample `/proc/diskstats` over 20 s during a read). If still slow, treat
   the card as failing: tell the operator, and propose copying irreplaceable folders off first.
3. Resume (finished files are skipped):

       rsync -a --prune-empty-dirs --partial --include='*/' --include='*.[mM][pP]3' --include='*.[mM]4[aA]' \
         --include='*.[wW][aA][vV]' --include='*.[wW][mM][aA]' --include='*.[fF][lL][aA][cC]' --include='*.[oO][gG][gG]' \
         --include='*.[oO][pP][uU][sS]' --include='*.[aA][aA][cC]' --exclude='*' \
         laptop.tail770fc2.ts.net:/media/user/3961-3235/MUSIC/ /data/music-staging/

4. Then `/data/library-api/venv/bin/python /home/user/Projects/library-api/scripts/import_music.py`. It moves staged
   files into the container, converts the 2 wma to FLAC, re-reads tags, checksums, prints `RESULT`/`TAGS`; failures
   go to `/data/music-import-failed.txt` (real file names: keep out of git). Then play a track (or ask the operator
   to), and remove `/data/music-staging` once nothing failed.

No unlanded work.
