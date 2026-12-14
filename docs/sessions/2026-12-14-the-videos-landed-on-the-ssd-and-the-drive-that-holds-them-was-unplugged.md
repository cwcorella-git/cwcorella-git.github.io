# 2026-12-14 — 15 GB of videos landed on the SSD, not the big drive, and the cold drive was unplugged

The operator asked how `/photos` compares with VG's albums and video, wanted to add about 15 GB of personal videos
at full quality, and wanted cold storage to cover the containers.

| # | item | state |
|---|---|---|
| 1 | Audit cold storage for the containers | **done** — already registered, nothing changed |
| 2 | Video in `/photos` and `/memes`: chunked upload, poster, signed streaming | **done, deployed** — `5d7f54f`, `library-api` `8b91997` |
| 3 | Consistent nightly snapshot of the three container databases | **done, not yet seen in a run** — server repo `c3af7d6b` |
| 4 | Import the laptop's videos, mark the source files | **done** — `library-api` `scripts/import_videos.py` |
| 5 | all / photos / videos switch; ignore the 1904 date | **done, deployed** — `93b5fa0` |
| 6 | Move originals to the HDD | **parked** by the operator — `godot-stream` `docs/media-storage-tiering-plan.md` (`17447cf`) |
| 7 | Rebuild the two truncated videos and upload the copies | **done** — `bc50158` (record only; no code) |
| 8 | Mobile playback, this site and VG | **proposed** — the operator deferred it |
| 9 | Show embedded video times in local time (they can read as UTC) | **proposed** |

## 1. VG's video path does not keep the original

VG re-encodes uploads to 720p H.265 and deletes the source (55 videos, 88 MB). Its albums are database records; we
have a text field. Neither encrypts at rest. Our container is plain files behind the operator token, and Cloudflare
sees the traffic unencrypted. Only promotion to Arweave seals. No promote button for videos.

## 2. The videos are on the SSD, and that was not said before the import

The container is on the SSD (cold HDD reads timed out, per `photos.py`); VG's videos are on `/data`. The operator
expected the hard drive. The earlier report said "104 GB free on the SSD" without saying this differs from VG.
90 GB free after the import. Nothing moved.

## 3. What came in

1,185 files: 1,146 videos and 39 exact duplicates. 982 videos carry the `motion` tag (Pixel motion-photo clips),
now hidden by default. Each laptop file's SHA-256 matched what was stored before it moved into `Videos/added/`.

Left on the laptop, outside `added/`, for upload testing: `IMG_2607.MOV`, `PXL_20250212_0231529452.mp4`,
`PXL_20250212_031422366.mp4`, `PXL_20250520_023710983.mp4`, `2022/PXL_20221216_141241269.mp4`,
`2023/PXL_20230309_005256277.mp4`, and four Takeout `.json` files. The browser cannot move them; do it on request.

## 4. Two videos were already truncated

`VID_20191211_031345.mp4` (473 MB, about 86% of its video data) and `PXL_20221217_025204000.mp4` (28 MB, about 61%)
have no `moov` index. The stored copies match the laptop's. At the operator's request both now sit at the top of
`PHOTOS/Videos` with `BROKEN-VIDEOS.txt`. They are also still in the container.

## 5. 1904 is QuickTime's "no date"

29 videos had no date set. `parseExifDate` now rejects 1904-01-01 (and 1903-12-31), so the file name or modified time
dates them. No stored data changed.

## Open

- **The videos are on no cold drive.** Last run 2026-12-12; the drive was not attached. Copies: the SSD and the
  laptop's `Videos/added/`. Keep that folder until a run includes `photos-container`.
- Verified: 555 site tests, 32 service tests, and a real 83 MB clip through upload, play, seek and download in Chrome
  against a throwaway backend. The 3 `svelte-check` errors in `custom-tags.mjs` predate this.
- Never verified: the live page with the operator's token; a phone upload; resume after a real dropped connection;
  the switch and new dates in a browser; MOV playback outside Chrome; `.wmv`/`.3gp` playback.
- `/data/library-api` carries its own local commit (`c114968`), others' uncommitted files, and my change
  cherry-picked as `f1330bb`. It is behind GitHub. Do not `git pull` it blindly.

## Later: the two truncated videos were rebuilt

Both had lost their index (no `moov`). Recovered H.264 frames from the length-prefixed `mdat` using a healthy clip from
the same camera as template, and the AAC audio from the bytes between frames. On a healthy file the method found all
688 frames with no decode errors. The usual tool (`untrunc`) was not built: the build step was blocked.

- `VID_20191211_031345_repaired.mp4`: 170 s with sound, a few blocky patches.
- `PXL_20221217_025204000_repaired.mp4`: 10 s with sound (the file's tail was zeros).

Frame timing is evenly spaced, not the original. Both are uploaded to `/photos` and sit in the laptop's `Videos/added/`.
The broken originals were left in place, in the container and on the laptop. Not watched through or listened to.
The recovery scripts were temporary and are deleted.

## Resume here

Nothing is half-edited or running, and no row is waiting to be picked up. Next is the operator watching the two
repaired videos and testing `/photos`; rows 8 and 9 only if asked. The videos, repaired ones included, are on no cold
drive yet. Site pushes need the `gh` helper (the SSH deploy key is refused):
`git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push https://github.com/cwcorella-git/cwcorella-git.github.io.git HEAD:main`.
From the 12-13 session, not checked today: the `transcript-paragraphs` user unit and its follow-up steps.

CLOSABLE: both truncated videos are rebuilt and uploaded; everything else is shipped or parked with a note.
