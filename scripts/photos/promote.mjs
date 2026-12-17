#!/usr/bin/env node
// Promote photos from the local library into the sealed capsule.
// Spec: docs/superpowers/specs/2026-11-28-photo-capsule.md
//
//   printf '%s' "$KEY" | node scripts/photos/promote.mjs promote <file|dir>... [options]
//   printf '%s' "$KEY" | node scripts/photos/promote.mjs sync    <dir>...        republish edited metadata
//   printf '%s' "$KEY" | node scripts/photos/promote.mjs verify  <dir>...        fetch, decrypt, hash-check
//
// Options: --mode passphrase|rawkey (default passphrase; must match the site's key mode)
//          --upload dry|turbo (default dry)   --outbox <dir> (dry; default ~/.photo-capsule/outbox)
//          --repo <dir> (default .)           --yes (required for turbo)   --force (re-promote)
// Turbo: ARWEAVE_WALLET=<jwk file>, and `npm i --no-save @ardrive/turbo-sdk`.
//
// The key is read from STDIN, never argv (same rule as encrypt-journals.mjs).
// What leaves this machine is ciphertext only. Per photo, three sealed blobs:
//   original  -> uploader (Arweave)      display copy (~2000 px WebP) -> uploader (Arweave)
//   thumb (~360 px WebP)                 -> <repo>/static/docs/private/photos/t/<id>.bin  (--collection memes: .../memes/)
// plus the metadata index shards <repo>/static/docs/private/photos/index-<year|undated>.enc.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { makeSealer } from '../../src/lib/photos/seal.mjs';
import { dryUploader, turboUploader } from './uploader.mjs';
import { walk, load, save } from './store.mjs';
import { entryFor, shardKey } from '../../src/lib/photos/lib.mjs';

const argv = process.argv.slice(2);
const cmd = argv.shift();
const opt = { mode: 'passphrase', upload: 'dry', repo: '.', collection: 'photos', outbox: join(homedir(), '.photo-capsule/outbox') };
const paths = [];
for (let i = 0; i < argv.length; i++) {
	const a = argv[i];
	if (a === '--yes' || a === '--force') opt[a.slice(2)] = true;
	else if (a.startsWith('--')) opt[a.slice(2)] = argv[++i];
	else paths.push(a);
}
if (!['promote', 'sync', 'verify'].includes(cmd) || process.stdin.isTTY) {
	console.error("usage: printf '%s' \"$KEY\" | node scripts/photos/promote.mjs promote|sync|verify <path>... (see file header)");
	process.exit(2);
}
const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const secret = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
if (!secret) { console.error('no key on stdin'); process.exit(1); }

const sealer = await makeSealer(secret, opt.mode);
// --collection photos|memes|avatars: same capsule layout, own folder (keep in step with src/lib/photos/collections.ts repoDir)
if (!['photos', 'memes', 'avatars'].includes(opt.collection)) { console.error('--collection must be photos, memes or avatars'); process.exit(2); }
const PHOTOS = join(resolve(opt.repo), 'static/docs/private', opt.collection);
const sha = (u8) => createHash('sha256').update(u8).digest('hex');
const files = paths.flatMap((p) => walk(resolve(p)));

// ── derived images ───────────────────────────────────────────────────────
function derive(file, tmp) {
	const display = join(tmp, 'display.webp'), thumb = join(tmp, 'thumb.webp');
	// [0] = first frame/page. -auto-orient bakes rotation in before -strip drops EXIF (and GPS) from the copies.
	// The ORIGINAL is sealed byte-for-byte, EXIF intact: that is the preservation copy.
	execFileSync('convert', [file + '[0]', '-auto-orient', '-resize', '2000x2000>', '-strip', '-quality', '82', display]);
	execFileSync('convert', [file + '[0]', '-auto-orient', '-thumbnail', '360x360>', '-strip', '-quality', '70', thumb]);
	return { display: new Uint8Array(readFileSync(display)), thumb: new Uint8Array(readFileSync(thumb)) };
}

// ── index shards ─────────────────────────────────────────────────────────
async function loadIndex() {
	const map = new Map();
	if (!existsSync(PHOTOS)) return map;
	for (const f of readdirSync(PHOTOS)) {
		if (!/^index-.+\.enc$/.test(f)) continue;
		for (const e of JSON.parse(await sealer.openDoc(JSON.parse(readFileSync(join(PHOTOS, f), 'utf8'))))) map.set(e.id, e);
	}
	return map;
}
async function writeIndex(map) {
	mkdirSync(PHOTOS, { recursive: true });
	const shards = new Map();
	for (const e of map.values()) {
		const k = shardKey(e.taken);
		(shards.get(k) ?? shards.set(k, []).get(k)).push(e);
	}
	for (const f of readdirSync(PHOTOS)) if (/^index-.+\.enc$/.test(f) && !shards.has(f.slice(6, -4))) rmSync(join(PHOTOS, f));
	// The viewer cannot list a static directory, so it reads this sealed manifest to learn the shards.
	const manifest = { v: 1, shards: [...shards].map(([key, list]) => ({ key, count: list.length })).sort((a, b) => a.key.localeCompare(b.key)) };
	writeFileSync(join(PHOTOS, 'manifest.enc'), JSON.stringify(await sealer.sealDoc(JSON.stringify(manifest))));
	for (const [k, list] of shards) {
		list.sort((a, b) => (a.taken ?? '').localeCompare(b.taken ?? '') || a.id.localeCompare(b.id));
		writeFileSync(join(PHOTOS, `index-${k}.enc`), JSON.stringify(await sealer.sealDoc(JSON.stringify(list))));
	}
}

const uploader = opt.upload === 'turbo'
	? await turboUploader(process.env.ARWEAVE_WALLET ?? '')
	: dryUploader(resolve(opt.outbox));

// ── commands ─────────────────────────────────────────────────────────────
if (cmd === 'promote') {
	const todo = files.filter((f) => { const sc = load(f); return sc && (opt.force || !sc.sealed); });
	const noSidecar = files.filter((f) => !load(f));
	if (noSidecar.length) console.error(`skipping ${noSidecar.length} without a sidecar (run scan first)`);
	const tmp = mkdtempSync(join(tmpdir(), 'photo-promote-'));
	try {
		// Build everything first so the plan (and the bill) is known before any upload.
		const built = [], dups = [];
		const index = await loadIndex();
		const queued = new Set();
		for (const f of todo) {
			const sc = load(f);
			// Byte-identical files share an id. Pay for the content once; later copies just point at it.
			if (!opt.force && (index.has(sc.auto.id) || queued.has(sc.auto.id))) { dups.push({ f, sc }); continue; }
			queued.add(sc.auto.id);
			try {
				const d = derive(f, tmp);
				const original = new Uint8Array(readFileSync(f));
				if (sha(original) !== sc.auto.sha256) { console.error(`CHANGED since scan, rescan first: ${f}`); continue; }
				built.push({ f, sc, display: await sealer.seal(d.display), thumb: await sealer.seal(d.thumb), original: await sealer.seal(original) });
			} catch (e) { console.error(`cannot convert ${f}: ${String(e.message).split('\n')[0]}`); }
		}
		const up = built.flatMap((b) => [b.display.length, b.original.length]);
		const totalUp = up.reduce((a, b) => a + b, 0);
		console.log(`plan: ${built.length} photos -> ${up.length} uploads, ${(totalUp / 1e6).toFixed(1)} MB sealed (${opt.upload})`);
		if (opt.upload === 'turbo') {
			const winc = await uploader.price(up);
			console.log(`turbo cost: ${winc} winc (${Number(winc) / 1e12} credits). Permanent and irreversible.`);
			if (!opt.yes) { console.log('re-run with --yes to upload'); process.exit(0); }
		}
		let n = 0;
		for (const b of built) {
			// Both uploads must succeed before anything is recorded; the sidecar is written straight
			// after, so a crash can never lead to paying twice for the same blob.
			const display = await uploader.upload(b.display), original = await uploader.upload(b.original);
			mkdirSync(join(PHOTOS, 't'), { recursive: true });
			writeFileSync(join(PHOTOS, 't', b.sc.auto.id + '.bin'), b.thumb);
			b.sc.sealed = { at: new Date().toISOString(), uploader: uploader.name, ar: { display, original }, displayBytes: b.display.length, thumbBytes: b.thumb.length };
			save(b.f, b.sc);
			index.set(b.sc.auto.id, entryFor(b.sc));
			if (++n % 50 === 0) await writeIndex(index);
		}
		for (const { f, sc } of dups) {
			const first = index.get(sc.auto.id);
			if (!first) { console.error(`duplicate ${f} points at a photo that failed to promote; rerun`); continue; }
			sc.sealed = { at: new Date().toISOString(), uploader: uploader.name, ar: first.ar, displayBytes: first.sizes.display, thumbBytes: first.sizes.thumb, duplicateOfSameBytes: true };
			save(f, sc);
		}
		await writeIndex(index);
		console.log(`promoted ${n}${dups.length ? `, ${dups.length} duplicate(s) pointed at existing copies (not uploaded again)` : ''}; index has ${index.size} photos`);
	} finally { rmSync(tmp, { recursive: true, force: true }); }
} else if (cmd === 'sync') {
	const index = await loadIndex();
	let n = 0;
	for (const f of files) { const sc = load(f); if (sc?.sealed) { index.set(sc.auto.id, entryFor(sc)); n++; } }
	await writeIndex(index);
	console.log(`synced ${n} entries; index has ${index.size} photos`);
} else {
	let ok = 0, bad = 0;
	for (const f of files) {
		const sc = load(f);
		if (!sc?.sealed) continue;
		try {
			const orig = await sealer.open(await uploader.fetch(sc.sealed.ar.original));
			if (sha(orig) !== sc.auto.sha256) throw new Error('original does not match its recorded sha256');
			if (!(await sealer.open(await uploader.fetch(sc.sealed.ar.display))).length) throw new Error('empty display copy');
			await sealer.open(new Uint8Array(readFileSync(join(PHOTOS, 't', sc.auto.id + '.bin'))));
			ok++;
		} catch (e) { bad++; console.error(`FAIL ${f}: ${e.message}`); }
	}
	console.log(`verify: ${ok} ok, ${bad} failed`);
	process.exitCode = bad ? 1 : 0;
}
