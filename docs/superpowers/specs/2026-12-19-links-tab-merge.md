# Links tab: one public collection, saved-links retired (spec, 2026-12-19)

Status: **spec only, nothing built.** Operator answers of 2026-12-19 are quoted where they decide something.

## What was measured (read-only survey, 2026-12-19)

- `~/Projects/apps/saved-links/catalog.json` holds **1,158** entries (its CLAUDE.md says 909: the 139 gamedev entries were copied to asset-index and are still here). 513 deep and verified, 645 light and unverified. 13 clusters.
- `src/lib/resources.json` (the public Links tab, 421 items, 11 clusters) is **exactly the `public:true` slice** of the catalogue: 421 in both, none only in the tab. So "bring the collections together" means marking more catalogue entries public and re-exporting, not a second import.
- The catalogue has **no star field, and no project-assignment or filter field**, per entry or in a file. Only `tags`.
- 622 entries are GitHub repos; stars could come from the public GitHub API. The other 536 have no equivalent.
- The exporter (`scripts/export-public-links.mjs`) refuses private, credentialed, `personal`-cluster, duplicate and secret-query entries, and exits non-zero. That stays.
- The private `/links` bookmarks (`LinkMeta`) have no cluster, kind or licence and no path into the tab.

## Decisions (operator)

1. **Publish deep entries only** in this step. Light entries wait for enrichment.
2. **The admin panel's `resources` tab is the only public/private toggle.** No per-bookmark toggle on `/links`; the private bookmarks stay as they are.
3. **`civic-reno` and `personal` do not go on the tab.** Their links were collected into an uncommitted file in `rstu-connect` (`data/saved-links-civic-personal.md`, 55 entries; one duplicate skipped). Never commit it.
4. **Game assets stay clearly separate** from links: own data files, own tab, own schema. Blurry items are accepted for this step.
5. **Rating becomes a star count where one exists**; other items may later get a sentiment from reviews. Not decided.
6. **saved-links is deprecated** once the merge lands. Enrichment comes afterwards.

## Plan

1. Mark the deep entries that pass the exporter's gates public (`mark_public.py`), run `export-public-links.mjs --confirm`. Expected: 513 deep minus those already public minus gated ones.
2. Schema: add optional `stars?: number` and `starsAt?: string` to `Resource` (every new field optional with a fallback; frontend ships before data). Show stars on cards where present; sort by stars.
3. Project assignments and filters: new data, private by default, edited from the admin panel's `resources` tab. Format and storage are open (see below).
4. Tab stays at 11 clusters; the 56 civic and personal entries are excluded by the exporter's existing rules.
5. Retire saved-links: freeze `catalog.json`, point its CLAUDE.md at the site, keep the private repo as the archive. Do not delete it.
6. Later: enrichment of light entries (licence, cost, self-host), stars fetch, thumbnails.

## Open

- Where project assignments are stored and how they are kept private while the tab is public (a sealed file, like `/photos` captions, is the likely shape).
- What "sentiment" means for non-GitHub items.
- The 2 credentialed URLs and 10 private entries need a human look before any flag changes.
- Whether the 139 gamedev entries stay in the catalogue or are removed after retirement.
- Never verified: that deep-only yields the expected count; the tab with 500+ rows on a phone (it has a jump rail but has not been loaded at that size).

## Answers to the open questions (operator, 2026-12-19)

7. Project assignments and filters live in a sealed file (content key, committed, like `/photos` captions). The public tab carries none of it; admin decrypts.
8. Sentiment is a star count only, where one exists. Reviews wait for enrichment.
9. The 2 credentialed URLs and 10 private entries stay private and out of the export. Reviewed later.
10. The 139 gamedev entries are merged into the assets tab: check them against the 1,508 assets rows and add any that are missing. Then the catalogue copy can retire.

Row 26 is no longer blocked on questions. Nothing is built.

## Correction (2026-12-19, build)

Decision 2 was read as a per-link switch in a `resources` admin tab. There is no such tab: the admin panel's `nav` tab already has a page-level public/admin switch for `resources` (currently `admin`). The operator confirmed (2026-12-19) that this is the toggle, so plan step A5 was dropped. Per-link visibility stays decided by the deep tier and the exporter's gates.

Step A6 built: `src/lib/resources/assignments.ts` (pure, tested), `assignmentsStore.svelte.ts` (loads and saves `static/docs/private/resource-assignments.enc` through `adminState.encryptContent()` and `commitFiles`), and an admin-only project filter and `+ project` control on the Links tab. The file does not exist until the first assignment is saved. Never seen on a screen.
