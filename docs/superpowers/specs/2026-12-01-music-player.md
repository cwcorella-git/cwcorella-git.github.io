# Music player — outline (2026-12-01)

Status: **v1 built 2026-12-01, never played in a browser.** Built: `MUSIC` collection (`kind: 'audio'`), `/music` route and nav entry,
library-api music container (audio ingest with tags via exiftool, `POST /music/{id}/stream-url`, signed `GET /music/{id}/stream` with Range),
pure queue logic (`src/lib/music/queueLogic.ts`, tested), `player.svelte.ts` (one `<audio>`, Media Session), `MusicBar.svelte` docked in the layout,
track rows in `MediaBrowser`. Not built: cover art, Arweave/capsule for audio (container only; capsule tracks are listed but not playable),
saved playlists, transcoding. Decision taken: serve originals.

## Decisions (operator, 2026-12-01)
- **Shape:** `music` is a third collection of the photos/memes module, not a separate page. It reuses `MediaBrowser`, tags, search, `hiddenByDefault` and the parity test.
- **Streaming:** library-api issues a short-lived signed URL; `<audio>` streams it with HTTP Range, so seeking works. (`<audio>` cannot send the bearer token.)
- **Playlists v1:** a queue only (play next, shuffle, repeat). Albums come from the album field. Saved playlists later.

## Reference: what VG has (checked 2026-12-01)
VG has no music player. Sound exists only in notes recordings: `RecordingPane.tsx` (plain `<audio>`, volume kept in
localStorage under `recordings:audio-volume`, timestamps seek) and `/api/uploads` (MIME map for wav/mp3/m4a/ogg/flac,
owner-gated). The VG gallery code has no audio.

## Plan
1. `collections.ts`: add `MUSIC` (`api /music`, `dir /docs/private/music`, `repoDir static/docs/private/music`); widen `Collection.id`; `/music` route as the same 9-line wrapper; `nav.json` entry (admin, adminLocked); parity test covers it.
2. library-api: `register(app, settings, "music")`, own folder and database (`LIBRARY_MUSIC`, default `/home/user/music-container`). Derivatives: ID3 tags, `durationSec`, cover thumbnail (instead of image sizes). Range-capable stream route plus a signed-URL endpoint.
3. Entry shape: photo fields map (title=track, people=artist, album, taken=release date); add `durationSec`, `mime`. Photo-specific parts of `MediaBrowser` (thumb grid, lightbox) get a media-kind switch driven by the collection, never by name.
4. Player: one docked bar that survives navigation, one `<audio>`; play/pause, seek, queue, remembered volume, Media Session API for lock-screen controls (the operator's main device is the phone).
5. Arweave promotion: audio is large; decide cost before enabling (`/arweave/*` is photos-only today).

## Not decided
Cover art source; whether sealed capsules ever hold audio; transcode to a streaming codec or serve originals.
