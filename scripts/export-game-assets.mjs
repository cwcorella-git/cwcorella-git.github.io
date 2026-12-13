#!/usr/bin/env node
// Writes static/resources/assets-{index,detail}.json from the asset-index catalogue.
// Workstation only (reads ~/Projects/apps/asset-index).
//
//   node scripts/export-game-assets.mjs --dry-run [--report FILE]
//   node scripts/export-game-assets.mjs --confirm
//
// Strings the wording gate withholds are counted here and listed in --report.
// To publish one anyway, add "<id>:<field>" to scripts/asset-text-allow.json.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { selectAssets } from './lib/public-assets.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = process.env.ASSET_INDEX ?? join(homedir(), 'Projects/apps/asset-index');
const OUT = join(HERE, '..', 'static', 'resources');
const ALLOW = join(HERE, 'asset-text-allow.json');

const argv = process.argv.slice(2);
const confirm = argv.includes('--confirm');
if (confirm === argv.includes('--dry-run')) {
	console.error('pass exactly one of --dry-run / --confirm');
	process.exit(2);
}
const report = argv.includes('--report') ? argv[argv.indexOf('--report') + 1] : null;

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const shotsDir = join(OUT, 'shots');
const shots = new Set(existsSync(shotsDir) ? readdirSync(shotsDir).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5)) : []);
const allow = new Set(existsSync(ALLOW) ? read(ALLOW) : []);
const { index, detail, withheld } = selectAssets(
	read(join(SRC, 'data/assets.json')).assets,
	read(join(SRC, 'data/tool-map.json')).groups,
	{ allow, shots }
);

const counts = {};
for (const w of withheld) counts[`${w.field} (${w.why})`] = (counts[`${w.field} (${w.why})`] ?? 0) + 1;
console.log(`records: ${index.items.length}; families: ${index.families.length}; withheld strings: ${withheld.length}`);
console.log(counts);
console.log(`index ${JSON.stringify(index).length} bytes, detail ${JSON.stringify(detail).length} bytes`);
if (report) {
	writeFileSync(report, withheld.map((w) => `${w.id}:${w.field}\t[${w.why}]\t${w.text}`).join('\n') + '\n');
	console.log(`withheld list: ${report}`);
}

if (confirm) {
	mkdirSync(OUT, { recursive: true });
	writeFileSync(join(OUT, 'assets-index.json'), JSON.stringify(index));
	writeFileSync(join(OUT, 'assets-detail.json'), JSON.stringify(detail));
	console.log(`wrote ${OUT}`);
}
