#!/usr/bin/env node
// Local photo library tool. Photos stay where they are; each gets a sidecar
// `<name>.<ext>.photo.json` next to it. Nothing is uploaded, encrypted or deleted.
// Spec: docs/superpowers/specs/2026-11-28-photo-capsule.md
//
//   node scripts/photos/photos.mjs scan <dir>                 index new/changed files, report
//   node scripts/photos/photos.mjs timeline <dir>             counts by year / month, undated bucket
//   node scripts/photos/photos.mjs find <dir> [filters]       --tag a --not b --text q --from 1998 --to 2001 --undated --album x
//   node scripts/photos/photos.mjs set <file...> [fields]     --title --caption --note --tag a,b --untag a --people a,b
//                                                              --album --place --author --source --date 1998-07 --fav|--unfav
//   node scripts/photos/photos.mjs show <file>                print one sidecar
//
// Requires `exiftool` on PATH (reads HEIC/RAW/video too).

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve, basename, relative } from 'node:path';
import {
	SCHEMA, isPhotoName, parseExifDate, dateFromFilename, parseManualDate, mergeSidecar, cleanTags, matchesFilter, effective
} from './lib.mjs';

const SIDECAR = '.photo.json';
const sidecarPath = (file) => file + SIDECAR;

function walk(dir, out = []) {
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		if (e.name.startsWith('.')) continue;
		const p = join(dir, e.name);
		if (e.isDirectory()) walk(p, out);
		else if (e.isFile() && isPhotoName(e.name)) out.push(p);
	}
	return out;
}

const sha256 = (file) =>
	new Promise((res, rej) => {
		const h = createHash('sha256');
		createReadStream(file).on('data', (c) => h.update(c)).on('end', () => res(h.digest('hex'))).on('error', rej);
	});

const TAGS = ['-DateTimeOriginal', '-CreateDate', '-OffsetTimeOriginal', '-OffsetTime', '-SubSecTimeOriginal', '-Make', '-Model', '-LensModel',
	'-ImageWidth', '-ImageHeight', '-Orientation', '-GPSLatitude', '-GPSLongitude', '-SourceFile'];

function readExif(files) {
	const out = new Map();
	for (let i = 0; i < files.length; i += 500) {
		const chunk = files.slice(i, i + 500);
		let json;
		try {
			json = execFileSync('exiftool', ['-json', '-n', '-q', '-m', ...TAGS, '-@', '-'], {
				input: chunk.join('\n'), maxBuffer: 1 << 28, encoding: 'utf8'
			});
		} catch (e) {
			json = e.stdout ?? '[]'; // exiftool exits 1 when some file is unreadable; keep the rest
		}
		for (const r of JSON.parse(json || '[]')) out.set(resolve(r.SourceFile), r);
	}
	return out;
}

function autoBlock(file, st, hash, x = {}) {
	const exifTaken = parseExifDate(x.DateTimeOriginal ?? x.CreateDate, x.OffsetTimeOriginal ?? x.OffsetTime, x.SubSecTimeOriginal);
	const gps = typeof x.GPSLatitude === 'number' && typeof x.GPSLongitude === 'number' && !(x.GPSLatitude === 0 && x.GPSLongitude === 0)
		? { lat: +x.GPSLatitude.toFixed(6), lon: +x.GPSLongitude.toFixed(6) } : null;
	return {
		id: hash.slice(0, 16),
		sha256: hash,
		name: basename(file),
		bytes: st.size,
		mtimeMs: Math.round(st.mtimeMs),
		width: x.ImageWidth ?? null,
		height: x.ImageHeight ?? null,
		camera: x.Make || x.Model || x.LensModel ? { make: x.Make ?? null, model: x.Model ?? null, lens: x.LensModel ?? null } : null,
		exifTaken,
		exifRaw: x.DateTimeOriginal ?? x.CreateDate ?? null,
		fileNameDate: dateFromFilename(basename(file)),
		gps,
		scanned: new Date().toISOString()
	};
}

const load = (file) => (existsSync(sidecarPath(file)) ? JSON.parse(readFileSync(sidecarPath(file), 'utf8')) : null);
const save = (file, sc) => writeFileSync(sidecarPath(file), JSON.stringify(sc, null, 2) + '\n');

async function scan(dir) {
	const files = walk(resolve(dir));
	const todo = [];
	let kept = 0;
	for (const f of files) {
		const sc = load(f);
		const st = statSync(f);
		if (sc && sc.auto.bytes === st.size && sc.auto.mtimeMs === Math.round(st.mtimeMs)) kept++;
		else todo.push(f);
	}
	const exif = todo.length ? readExif(todo) : new Map();
	for (const f of todo) {
		const st = statSync(f);
		const hash = await sha256(f);
		save(f, mergeSidecar(load(f), autoBlock(f, st, hash, exif.get(f))));
	}
	// report over everything
	const bySrc = {}, warn = {}, byHash = new Map();
	let gps = 0;
	for (const f of files) {
		const sc = load(f);
		const e = effective(sc, sc.auto.mtimeMs);
		bySrc[e.dateSource] = (bySrc[e.dateSource] ?? 0) + 1;
		for (const w of e.warnings) warn[w] = (warn[w] ?? 0) + 1;
		if (sc.auto.gps) gps++;
		(byHash.get(sc.auto.sha256) ?? byHash.set(sc.auto.sha256, []).get(sc.auto.sha256)).push(relative(dir, f));
	}
	const dupes = [...byHash.values()].filter((v) => v.length > 1);
	console.log(`${files.length} photos: ${todo.length} indexed, ${kept} unchanged`);
	console.log('date source:', bySrc);
	console.log('warnings:', warn, '| with GPS:', gps);
	console.log(`duplicate groups (same bytes): ${dupes.length}`);
	for (const d of dupes) console.log('  ' + d.join('  =  '));
	return { files, bySrc, warn, dupes };
}

function entries(dir) {
	return walk(resolve(dir)).map((f) => ({ f, sc: load(f) })).filter((x) => x.sc);
}

function timeline(dir) {
	const by = new Map();
	for (const { sc } of entries(dir)) {
		const e = effective(sc, sc.auto.mtimeMs);
		const key = e.taken ? e.taken.slice(0, 4) : 'undated';
		const m = e.taken && e.precision !== 'year' ? e.taken.slice(5, 7) || '??' : '--';
		const y = by.get(key) ?? by.set(key, new Map()).get(key);
		y.set(m, (y.get(m) ?? 0) + 1);
	}
	for (const y of [...by.keys()].sort()) {
		const months = [...by.get(y)].sort().map(([m, n]) => `${m}:${n}`).join(' ');
		console.log(`${y}  ${[...by.get(y).values()].reduce((a, b) => a + b, 0)}   ${months}`);
	}
}

function parseArgs(argv) {
	const a = { _: [] };
	for (let i = 0; i < argv.length; i++) {
		if (!argv[i].startsWith('--')) { a._.push(argv[i]); continue; }
		const k = argv[i].slice(2);
		if (['fav', 'unfav', 'undated'].includes(k)) a[k] = true;
		else a[k] = argv[++i];
	}
	return a;
}

const csv = (s) => (s ?? '').split(',');

function find(dir, a) {
	const inc = cleanTags(csv(a.tag)), exc = cleanTags(csv(a.not));
	const q = a.text?.toLowerCase();
	for (const { f, sc } of entries(dir)) {
		const e = effective(sc, sc.auto.mtimeMs);
		if (!matchesFilter(sc, { include: inc, exclude: exc })) continue;
		if (a.undated && e.taken) continue;
		if (a.from && (!e.taken || e.taken.slice(0, 4) < a.from)) continue;
		if (a.to && (!e.taken || e.taken.slice(0, 4) > a.to)) continue;
		if (a.album && sc.user.album !== a.album) continue;
		if (q && !`${sc.user.title} ${sc.user.caption} ${sc.user.note} ${sc.user.place} ${sc.user.people.join(' ')}`.toLowerCase().includes(q)) continue;
		console.log(`${(e.taken ?? 'undated').padEnd(25)} ${e.dateSource.padEnd(8)} ${relative(resolve(dir), f)}  [${sc.user.tags.join(',')}]`);
	}
}

function set(files, a) {
	for (const f of files) {
		const sc = load(resolve(f));
		if (!sc) { console.error(`no sidecar for ${f}; run scan first`); process.exitCode = 1; continue; }
		const u = sc.user;
		for (const k of ['title', 'caption', 'note', 'album', 'place', 'author']) if (a[k] !== undefined) u[k] = a[k];
		if (a.source !== undefined) u.sourceUrl = a.source;
		if (a.tag) u.tags = cleanTags([...u.tags, ...csv(a.tag)]);
		if (a.untag) u.tags = u.tags.filter((t) => !cleanTags(csv(a.untag)).includes(t));
		if (a.people) u.people = [...new Set([...u.people, ...csv(a.people).map((s) => s.trim()).filter(Boolean)])];
		if (a.fav) u.favorite = true;
		if (a.unfav) u.favorite = false;
		if (a.date !== undefined) {
			if (a.date === '') u.manualDate = null;
			else {
				const d = parseManualDate(a.date);
				if (!d) { console.error(`bad date "${a.date}" (use 1998, 1998-07, 1998-07-04 or a full ISO time)`); process.exitCode = 1; continue; }
				u.manualDate = d;
			}
		}
		save(resolve(f), sc);
	}
}

const [cmd, ...rest] = process.argv.slice(2);
const a = parseArgs(rest);
if (cmd === 'scan') await scan(a._[0] ?? '.');
else if (cmd === 'timeline') timeline(a._[0] ?? '.');
else if (cmd === 'find') find(a._[0] ?? '.', a);
else if (cmd === 'set') set(a._, a);
else if (cmd === 'show') console.log(readFileSync(sidecarPath(resolve(a._[0])), 'utf8'));
else {
	console.error('usage: photos.mjs scan|timeline|find|set|show  (see header of this file)');
	process.exit(2);
}
void SCHEMA;
