# /music overhaul: singles, mixes, collections, queue, header (spec, 2026-12-18)

Status: **draft for the operator's approval. Nothing here is built.** Starts from `docs/music-player-baseline.md`
(what the player does today) and `docs/superpowers/specs/2026-12-01-music-player.md` (the original spec).

## 1. What the operator asked for (2026-12-18, quoted)

- "a way to play just singles, just playlists"
- "a way to put music into collections (tag them)"
- "a full suite of play management features"
- "the whole header of this music page needs an overhaul"
- Answers: playlists are "the long tracks ... lots of songs in one track"; collections are tags, **collections only**
  (no hand-ordered playlists); wants queue view, play album/artist/collection, multi-select bulk tag, the baseline bugs
  fixed; "the interface needs to be streamlined. scrolling loads more when you reach the bottom and there's a delay
  when songs are loading in the interface."

## 2. Reading of the answers (to confirm)

| word | meaning here | basis |
|---|---|---|
| single | an ordinary track | by elimination |
| playlist | **a mix**: one long file that holds many songs | "the long tracks ... lots of songs in one track" |
| collection | a tag you put on tracks yourself; many per track; no order of its own | "Collections only" |

"Playlist" is the operator's word for a mix, so the UI says **Mixes** only if he prefers; default label is
**Playlists** to match his usage. There is no hand-ordered list object. A collection played as a queue goes in
album/track order, then date.

## 3. Data model: nothing new on the server

- **Collection = a tag** in the record's `user.tags` (already stored, already editable, already filterable;
  `containerLogic.ts` `tags`, bulk path `tagUpdate` at `containerLogic.ts:108`). Genre from the file tag is only the
  starting tag and stays. Collections are tags the operator typed, so the header lists them separately from genres:
  a collection is any tag that is not the file's own genre. (If that proves fuzzy: a `c:` prefix. Decide at build.)
- **Single vs playlist is derived, not stored**: playlist when `durationSec >= MIX_MIN_SEC` (default **20 min**);
  when duration is missing (ogg, opus, aac today), fall back to size `>= 60 MB`. An override is one tag,
  `mix` / `single`, set from the lightbox or bulk select. Threshold is one constant, revisable.
- Durations for ogg and opus are wrong or empty today (baseline). Fix with ffprobe at ingest or a backfill; until then the
  size fallback carries it. This matters more now because the split depends on it.

## 4. Features

1. **Mode** (header, one tap): All, Singles, Playlists. Filters the list; the queue built from a row is the shown list.
2. **Collections** in the filter: pick one or more; shows a count. Add or remove from the lightbox (exists) and from
   multi-select (new).
3. **Multi-select**: long-press or a select button; bar shows count with add to collection, remove from collection,
   play next, add to queue, mark as playlist or single, trash. Uses the existing batch edit path.
4. **Queue view** (new panel from the bar): now playing, up next; reorder, remove, clear; add to queue and play next
   from any row; saved in `localStorage` so a reload keeps it.
5. **Play group**: a play button on an album, artist or collection header plays it in order (disc, track, title).
   Needs the audio sort from the baseline's step 2 (artist, album, disc, track) and group-by artist, album, collection,
   in addition to the current year and month.
6. **Bugs from the baseline**, fixed first and tested: expired or rejected link (ask for a fresh link and retry once,
   clear the error on success), "play next" duplicating the playing track, row button restarts instead of pausing;
   plus: a failed track skips to the next, trashing a queued track prunes it, logout stops the player.

## 5. Header and layout (streamlined)

One compact header band, below the nav and clear of the content (the earlier header fix `47ac32d` stays):

- Row 1: title, mode switch (All · Singles · Playlists), search, a **Select** toggle.
- Row 2 (collapses to one line, chips scroll sideways on a phone): collections as chips with counts, **More** opens the
  full tag panel. Sort and group controls sit in a single menu, not three dropdowns.
- No artist chip wall: artists and albums live behind the filter panel, searchable, not drawn all at once
  (baseline: 326 chips, 350 ms).
- Mobile first (the operator is on a phone): thumb-sized targets, one row of actions, the player bar unchanged in place.
- Photos, memes and avatars share `MediaBrowser.svelte`; the music header is a music-only component so the shared
  browser stays as it is. Mocks first (see §8).

## 6. Loading and scroll delay

Findings to confirm by measurement before changing anything (baseline, desktop, local API, 3,007 rows): first rows
about 0.7 s, search about 45 ms, but rows are added in chunks of 160 and never removed, the list is one 1.3 MB
request, and the album sort keys on a content hash. The operator reports a delay when rows load at the bottom.

Plan: (a) measure on the phone against the real container (now about 1,570 tracks, not 3,007 synthetic); (b) render
rows by window, removing rows far off screen, so cost stops growing as you scroll; (c) cheap row (no per-row work
beyond text) and fixed row height so the scroll position holds; (d) if the first load is the delay, send the list
once and cache it (`sessionStorage` or memory with a version stamp), and show rows before the filter panel is built.
Nothing in (b) to (d) is chosen until (a) says where the time goes.

## 7. Order of work

| # | item | note |
|---|---|---|
| 1 | Baseline bugs (§4.6) | tests with each; small |
| 2 | Sort and group: artist, album, disc, track; play group | needs tags already on the server (`9d885cd`, deployed) |
| 3 | Queue view, saved across reload | pure logic in `queueLogic.ts` with tests |
| 4 | Mode switch and single/playlist split, ffprobe durations | threshold constant, override tag |
| 5 | Collections chips and multi-select bulk tag | batch edit path exists |
| 6 | Header overhaul and scroll/loading work | after mocks; measure first |

## 8. Open, for the operator

- Is a "playlist" a long mix file, and is 20 minutes the right line? (Reading in §2.)
- Header mocks: two or three layouts rendered to pick from before step 6.
- Collections as plain tags versus a `c:` prefix, if genres clutter the chips.
- Never verified: playback on a real phone, large mp3s, the imported library's real durations and tags on screen.
