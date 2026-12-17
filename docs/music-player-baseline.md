# /music player: baseline check (2026-12-17)

## "mpc player"

Nothing in either repo matches "mpc" (also no MPD client and no MPC-sampler style UI). The player is:

- `src/lib/music/player.svelte.ts`: one `<audio>` for the whole site, plus Media Session
- `src/lib/music/queueLogic.ts`: pure queue logic
- `src/lib/components/MusicBar.svelte`: the docked bar, mounted in `src/routes/+layout.svelte`
- `src/routes/music/+page.svelte` -> `src/lib/components/MediaBrowser.svelte`: the list (shared with photos, memes and avatars)

It is probably what the operator means by "mpc player", but that is an inference. Ask if he expects something else.

## How it was checked

`npm test`: 584 passed. Then the built site and a temporary local library-api in Google Chrome (headless), with generated sine-wave files in all 7 formats, then 3000 synthetic database rows (no audio behind them). `psycopg` is not installed for the system Python, so journals was given a stub module. The live service was not touched. Temp data was removed and `build/` rebuilt without the test URL.

Not checked: phones, iOS or Safari, lock-screen controls, sound output, real link expiry (simulated with a 403), a real-size library on the workstation disk.

The music spec and `docs/STATE.md:117` say "never played in a browser". It has now played in desktop Chrome.

## Features

"Run" means verified by running; "read" means verified by reading only.

| Feature | Where | State |
|---|---|---|
| Play mp3, m4a, aac, ogg, opus, flac, wav | `player.svelte.ts:49` | run |
| Pause, resume, seek | `MusicBar.svelte` | run |
| Next, previous | `queueLogic.ts` | run |
| Auto-advance at end of track | `player.svelte.ts:36` | read (queue logic unit-tested) |
| Previous restarts after 3 s | `queueLogic.ts` | read (unit-tested) |
| Repeat off/all/one | `player.svelte.ts`, `queueLogic.ts` | read (unit-tested) |
| Shuffle | `player.svelte.ts:118` | read; only applies to the next row you press |
| Volume, remembered | `player.svelte.ts` | read; slider hidden at 720 px and below |
| Play next | `player.svelte.ts:106` | run; **broken** for the playing track |
| Row button pauses the playing track | `MediaBrowser.svelte:360` | **broken** (restarts it) |
| Playback survives navigation | `+layout.svelte` | run |
| Close player | `player.svelte.ts:119` | run |
| Phone layout (390 px) | `MusicBar.svelte` | run |
| Media Session title/artist/album | `player.svelte.ts:61` | run (title only asserted) |
| Lock-screen play/pause/prev/next/seek | `player.svelte.ts:40-44` | read; no `playbackState` or position state |
| Signed stream links | `containerApi.ts:86`, `photos.py:434` | run (play and seek) |
| Recovery from an expired link | `player.svelte.ts:37` | **broken** |
| Title, artist, album from file tags | `containerLogic.ts:40-47` | run; aac showed none, wav no album |
| Duration in list | `containerLogic.ts` | run; **wrong** for ogg, empty for opus and aac |
| Track number order | `photosLogic.ts:145` | **missing** |
| Group by artist, album or folder | | **missing** (grouped by year and month) |
| Filter by album, artist, genre tag | `MediaBrowser.svelte:306,317` | read; panel rendering run |
| Text search | `photosLogic.ts:52` | run |
| Lazy list rendering | `MediaBrowser.svelte:102-115` | run |
| Queue view, remove, reorder | | **missing** |
| Saved playlists, cover art | | missing (spec says not built) |
| Edit metadata, trash, download | lightbox | read |
| Browser upload, folder drop | `uploadQueue.svelte.ts`, `dropFiles.ts` | run for the API route only; UI read |
| Server-side bulk import | | **missing** (no script) |

## Findings

1. **Expired or rejected link leaves the player stuck.** Links last 6 h (`photos.py:58`). With the stream request returning 403, the bar showed the raw browser error ("Failed to load because no supported source was found.") while the button still read "pause". By reading: after a long pause, `toggle()` (`player.svelte.ts:95`) reuses the old `src` and never asks for a new link, and `_error` is not cleared when playback later starts.
2. **"Play next" on the playing track duplicates it** (`queueLogic.ts:41-42`): `rest` drops the current index and every other copy of `id`, then both `cur` and `id` are inserted. In the run, Next replayed the same track.
3. **The row shows a pause icon but restarts the track** (`MediaBrowser.svelte:360-361`): it always calls `player.play`, never `toggle`.
4. **Albums play in effectively random order.** Sorting is by date, then by id, which is a content hash (`photosLogic.ts:145`). The track number is never used. The server asks exiftool for `-Track` only (`photos.py:48`), but m4a, flac, ogg and opus reported it as `TrackNumber`, so for those it is not even stored.
5. **The release year is ignored.** `-Year` is stored for some formats but `containerToEntry` never reads it, and flac, ogg and opus report `Date`, which is not requested. Files are dated by capture date, filename or file modified time, so a library lands under its copy dates.
6. By reading: trashing a queued track does not remove it from the queue (`pruneQueue`, `queueLogic.ts:49`, has no caller outside tests), so reaching it gives an error and playback stops there. An error on any track does not skip to the next.
7. By reading: logout does not call `player.stop()`, so the bar and playback stay after admin is off.
8. By reading: on iOS, the `await` for the link before `play()` may trigger "Press play to start.", and background auto-advance, which needs a fetch between tracks, may stall. Test on the phone.

## What matters for a bulk import

**Fix before importing** (tags are read once, at ingest):

- Add `-TrackNumber`, `-DiscNumber`, `-Date` and probably `-AlbumArtist` to `AUDIO_TAGS`. Otherwise every record needs re-reading later.
- Fix durations for ogg and opus (ffprobe would do it; inferred, not tried). Test real aac files; the generated one carried no tags.

**Writing the importer**

- `photos.ingest()` (`photos.py:222`) **moves** its input (`os.replace`, line 238) and unlinks it on a duplicate. Never point it at the source library. Copy each file into `<music root>/tmp` first, or upload over HTTP.
- Pass `mtime_ms`; without it most tracks are "undated".
- Only mp3, m4a, aac, ogg, opus, flac and wav are accepted. Anything else (wma, aiff, cover images) needs skipping or converting.
- Folder structure is discarded; only the basename is kept. Untagged files have nothing but their file name, so derive artist and album from the path at import time if the folders carry them.
- Identity is the file hash: reruns are safe, but the same song in two encodings appears twice.
- The default root is `/home/user/music-container` on the SSD, which had 78 GB free today. Copying needs the library's full size there.

**Frontend at scale** (3007 entries, desktop, local API)

- First rows in about 0.7 s; search in about 45 ms; 160 rows rendered, then more on scroll. Usable.
- The list is one unpaginated request with everything: 1.3 MB, about 440 bytes per track. 10,000 tracks would be about 4.4 MB on each fresh load (extrapolated). It is loaded once per page session, so reload after a server import.
- The filter panel took 350 ms and drew every artist as a chip (300 artists, 326 chips in all, no cap). Albums are one dropdown of 300. Genres become tags, capped at 24 with "more".
- Scrolling keeps adding rows and never removes them.
- One artist's tracks came out shuffled across discs and albums (finding 4). There is no artist or album view and no "play album" action.
- The queue is the whole filtered list in screen order, held in memory and lost on reload. So "play this album" means: filter by album, press the first row, and get the wrong order.
- Streaming is per track: one token request, then a signed URL with Range. The bearer token never enters the URL. Size of the library does not affect this.
- Browser upload is a poor route for thousands of files: 3 at a time, and each finished file copies the whole list (`photoState.svelte.ts:77`), so cost grows with the square of the count (by reading).

## Suggested order

1. Server tags (track, disc, date, album artist), then import.
2. Sort audio by artist, album, disc, track, and group the list that way.
3. Fix findings 1 to 3.
4. Queue view and "play album".
