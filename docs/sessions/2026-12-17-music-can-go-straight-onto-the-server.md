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
