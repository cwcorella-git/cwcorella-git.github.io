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
