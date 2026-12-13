# 2026-12-13 — the asset index's public-looking fields already carried private verdicts

The operator asked what it would take to bring the asset index's features to `/resources`, then approved a plan:
a second tab for the 1,478 `asset-index` records. Unrelated to the journals work of the day before.
Plan: `~/.claude/plans/delightful-shimmying-blum-of-ddff5469-4c60-4c7f-bebc-5b2059743b43.md`.

| # | item | state |
|---|---|---|
| 1 | Public export with a field allowlist and a wording gate | **done** — `feac6ca` |
| 2 | Game-assets tab: search, filters, cards, details | **done, deployed** — `2d19fc8` |
| 3 | Compare (4) and the 58 families | **done, deployed** — `2d19fc8` |
| 4 | Own screenshots or renders for records without a picture (747) | **proposed** |
| 5 | Cost reads "Unknown" for prices like "USD 0.00 base" | **proposed** — same rule as `asset-index/desktop/labels.py` |
| 6 | Let individual withheld strings back (245) | **proposed** — `scripts/asset-text-allow.json`, entries `"<id>:<field>"` |
| 7 | Plan tab and review editing on the site | **parked** by the operator |

## 1. A field allowlist was not enough

Projects, status, priority, notes and review live in their own fields, so an allowlist drops them. But summaries,
features and "added value" also carried the operator's judgement ("excluded from the current shortlist", "check ...
for style fit", "compare with ..."). The export withholds any string matching the wording gate
(`scripts/lib/public-assets.mjs`) and keeps the record. 245 strings are withheld; some are harmless sellers' "our".
The gate is pattern matching and can miss things. The operator saw the counts, three examples per reason and six
sample records, and chose to publish as is; the gate gained the "comparison note" patterns before that.

## 2. What the operator ruled

Facts, added value, built-in alternative and family membership are public. Project fit and names, shortlist/exclude,
priority, notes, how far an item was checked and family test plans are private. Pictures: link the store image,
replaced by a screenshot at `static/resources/shots/<id>.webp` when one exists. Family "decisions" in
`tool-map.json` turned out to be test plans, not verdicts.

## 3. `position: fixed` inside the glass panel is not the screen

The panel's `backdrop-filter` contains fixed children, so the first detail overlay opened at the top of the panel
and was see-through. It is now a native `<dialog>` opened with `showModal()`.

## 4. Two false alarms while checking

A preview server left from an earlier run kept the port and served the old build. The first live check found no
cards because it ran as the deploy was still propagating; the retry loaded 60 cards, 24 store images, none broken.

## Open

- Verified: `npm test` (539) and build pass; 3 `svelte-check` errors in `custom-tags.mjs`, a file not touched.
  Filters, detail links, Back/Forward, compare and families ran in headless Chrome at phone and desktop width on the
  local build. On the live site only loading and images at phone width were checked. Not tried on a real phone.
- The plan's JumpRail was not used: cards load 60 at a time.
- `asset-index` edits reach the site only when the export is re-run.

## Resume here

Nothing on this tab is half done. Pull first (`main` moves on its own). To refresh the data:
`git -C ~/Projects/apps/asset-index pull`, then `node scripts/export-game-assets.mjs --confirm`, `npm test`, commit
`static/resources`, push.

Still pending from the other arc: the VG transcript paragraph run (user unit `transcript-paragraphs`, active,
600/14195 with about 23 h left when this was written; it does not survive a reboot). When it has stopped, do the
last `/library` refresh: `~/Projects/library-api`,
`tools/sourcing/youtube/docs/sessions/2026-12-12-most-transcripts-had-no-paragraphs-and-the-old-split-dropped-quotes.md`,
"Resume here (2026-12-13)". No background task belongs to this Claude session.
