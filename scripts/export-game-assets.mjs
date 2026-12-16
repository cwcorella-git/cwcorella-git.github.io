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
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { selectAssets, selectPrivate } from './lib/public-assets.mjs';
import { importPublic, seal, VG_DIR } from '../src/lib/journals/capsule.ts';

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
const thumbsDir = join(OUT, 'thumbs');
const thumbs = new Set(existsSync(thumbsDir) ? readdirSync(thumbsDir).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5)) : []);
const allow = new Set(existsSync(ALLOW) ? read(ALLOW) : []);
// the catalogue's own gate: nothing is exported from data it rejects
const check = spawnSync('python3', ['-B', join(SRC, 'scripts/check_assets.py')], { stdio: 'inherit' });
if (check.status !== 0) {
	console.error('check_assets.py failed; nothing written');
	process.exit(1);
}
const records = read(join(SRC, 'data/assets.json')).assets;
const groups = read(join(SRC, 'data/tool-map.json')).groups;
const picksFile = join(SRC, 'data/plan-picks.json');
const rulesFile = join(SRC, 'data/plan-rules.json');
const { index, detail, withheld } = selectAssets(records, groups, { allow, shots, thumbs });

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
	await writePrivate();
}

// Sealed bytes differ on every run, so a local hash says whether the content did.
async function writePrivate() {
	const root = join(HERE, '..');
	const file = join(root, 'static/docs/private/assets.bin');
	const { spki } = read(join(root, VG_DIR, 'public.json'));
	const data = selectPrivate(records, groups, existsSync(picksFile) ? read(picksFile) : {}, existsSync(rulesFile) ? read(rulesFile) : {}, withheld);
	const stamp = createHash('sha256').update(spki).update(JSON.stringify(data)).digest('hex');
	const state = join(homedir(), '.local/share/asset-export');
	const stampFile = join(state, 'private.sha256');
	if (existsSync(file) && existsSync(stampFile) && readFileSync(stampFile, 'utf8') === stamp) return console.log('private part unchanged');
	writeFileSync(file, await seal(await importPublic(spki), data));
	mkdirSync(state, { recursive: true, mode: 0o700 });
	writeFileSync(stampFile, stamp);
	console.log(`sealed ${Object.keys(data.items).length} private records`);
}
