#!/usr/bin/env node
// Writes src/lib/resources.json (baked into the page at build, like books.json) from the saved-links catalogue.
// Items added to that file by hand (not in the catalogue) are kept; delete those in the file itself.
// Workstation only (reads ~/Projects/apps/saved-links/catalog.json).
//
//   node scripts/export-public-links.mjs --dry-run
//   node scripts/export-public-links.mjs --confirm
//
// Exits non-zero if any entry marked public trips a leak gate: fix or unmark it
// (python3 mark_public.py --unmark ID in saved-links), never bypass the gate.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { selectPublic, keepHandAdded } from './lib/public-links.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CATALOG = process.env.SAVED_LINKS_CATALOG ?? join(homedir(), 'Projects/apps/saved-links/catalog.json');
const TAXONOMY = process.env.SAVED_LINKS_TAXONOMY ?? join(dirname(CATALOG), 'taxonomy.json');
const OUT = join(HERE, '..', 'src', 'lib', 'resources.json');

// Public headings that differ from the private taxonomy's. The private cluster is
// about data brokers; nothing on that subject is published, so its public face
// is just the tools.
const PUBLIC_LABELS = {
	'privacy-opsec': { name: 'Privacy & security tools', description: 'Hardware keys, encrypted storage and authentication, and privacy-minded services.' }
};

const argv = process.argv.slice(2);
const confirm = argv.includes('--confirm');
if (confirm === argv.includes('--dry-run')) {
	console.error('pass exactly one of --dry-run / --confirm');
	process.exit(2);
}

const { entries } = JSON.parse(readFileSync(CATALOG, 'utf8'));
const { items: exported, refused } = selectPublic(entries);
// A missing or unreadable OUT must stop the run: writing without it would drop the hand-added items.
const previous = JSON.parse(readFileSync(OUT, 'utf8'));
const { items, kept } = keepHandAdded(exported, previous.items, entries);
console.log(`catalogue: ${entries.length} entries; public: ${exported.length}; hand-added kept: ${kept.length}; refused: ${refused.length}`);
for (const r of refused) console.error(`REFUSED ${r.id}: ${r.why}`);
if (refused.length) process.exit(1);

if (confirm) {
	mkdirSync(dirname(OUT), { recursive: true });
	const used = new Set(items.map((i) => i.cluster));
	const clusters = JSON.parse(readFileSync(TAXONOMY, 'utf8')).clusters
		.filter((c) => used.has(c.id))
		.map(({ id, name, description }) => ({ id, ...(PUBLIC_LABELS[id] ?? { name, description }) }));
	// Headings the taxonomy no longer has but a hand-added item still sits under.
	clusters.push(...previous.clusters.filter((c) => used.has(c.id) && !clusters.some((n) => n.id === c.id)));
	writeFileSync(OUT, JSON.stringify({ clusters, items })); // minified, no trailing newline, like books.json
	console.log(`wrote ${OUT}`);
}
