/**
 * compare-journals.mjs
 *
 * Which cwcorella journals are already in VG's notes? Read-only on both sides.
 *
 * Run it on the workstation, in your own terminal:
 *   node scripts/compare-journals.mjs
 * It asks for the content key (not echoed). The key is never read from argv.
 *
 * The report holds journal titles in plain text, so it is written outside the
 * repo (mode 0600): ~/.cache/journal-compare/report.md
 *
 * For tests: --dir <static/docs/private copy> --vg <file of JSON lines> --out <file>,
 * with the key on stdin.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { webcrypto } from 'node:crypto';

const { subtle } = webcrypto;

const opt = (name, fallback) => {
	const i = process.argv.indexOf(`--${name}`);
	return i > -1 ? process.argv[i + 1] : fallback;
};
const DIR = opt('dir', new URL('../static/docs/private', import.meta.url).pathname);
const VG_FILE = opt('vg', null);
const OUT = opt('out', join(homedir(), '.cache/journal-compare/report.md'));

async function readKey() {
	if (!process.stdin.isTTY) {
		const chunks = [];
		for await (const c of process.stdin) chunks.push(c);
		return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
	}
	process.stderr.write('Content key (hidden): ');
	const muted = new Writable({ write: (_c, _e, done) => done() });
	const rl = createInterface({ input: process.stdin, output: muted, terminal: true });
	const answer = await new Promise((resolve) => rl.question('', resolve));
	rl.close();
	process.stderr.write('\n');
	return answer;
}

const b64 = (s) => Buffer.from(s, 'base64');

/** Same two schemes as src/lib/admin/crypto.ts: an empty salt means raw key. */
function decryptor(secret) {
	const cache = new Map();
	async function keyFor(salt) {
		if (cache.has(salt)) return cache.get(salt);
		let key;
		if (!salt) {
			const s = secret.trim();
			const raw = /^[0-9a-fA-F]{64}$/.test(s) ? Buffer.from(s, 'hex') : b64(s);
			if (raw.length !== 32) throw new Error('not a raw key');
			key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
		} else {
			const material = await subtle.importKey('raw', Buffer.from(secret), 'PBKDF2', false, ['deriveKey']);
			key = await subtle.deriveKey(
				{ name: 'PBKDF2', salt: b64(salt), iterations: 200_000, hash: 'SHA-256' },
				material,
				{ name: 'AES-GCM', length: 256 },
				false,
				['decrypt']
			);
		}
		cache.set(salt, key);
		return key;
	}
	return async (path) => {
		const doc = JSON.parse(readFileSync(path, 'utf8'));
		const plain = await subtle.decrypt({ name: 'AES-GCM', iv: b64(doc.iv) }, await keyFor(doc.salt), b64(doc.ct));
		return new TextDecoder().decode(plain);
	};
}

/** Words only, so markdown, HTML, Zim headers and whitespace don't count as differences. */
function words(text) {
	return (text ?? '')
		.replace(/^(content-type|wiki-format|creation-date):.*$/gim, ' ')
		.replace(/<[^>\n]*>/g, ' ')
		.replace(/&[a-z#0-9]+;/gi, ' ')
		.toLowerCase()
		.match(/[\p{L}\p{N}]+/gu) ?? [];
}

const SHINGLE = 5;
function shingles(w) {
	const set = new Set();
	if (!w.length) return set;
	if (w.length < SHINGLE) return set.add(w.join(' '));
	for (let i = 0; i + SHINGLE <= w.length; i++) set.add(w.slice(i, i + SHINGLE).join(' '));
	return set;
}

function vgNotes() {
	const sql = `select row_to_json(t) from (
		select n.id, n.title, n.content, n.is_deleted, c.name as category
		from wiki.notes n left join wiki.note_categories c on c.id = n.category_id
		where n.kind = 'journal' order by n.id) t`;
	const out = VG_FILE
		? readFileSync(VG_FILE, 'utf8')
		: execFileSync(
				'docker',
				['exec', 'veritable-games-postgres', 'psql', '-U', 'postgres', '-d', 'veritable_games', '-At', '-c', sql],
				{ encoding: 'utf8', maxBuffer: 1024 ** 3 }
			);
	return out.split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

// ── cwcorella side ────────────────────────────────────────────────────────
const decrypt = decryptor(await readKey());
let index;
try {
	index = JSON.parse(await decrypt(join(DIR, 'journals-index.enc')));
} catch {
	console.error('Could not decrypt the journals index. Wrong key?');
	process.exit(1);
}

const mine = [];
const unread = [];
for (const meta of index) {
	const path = join(DIR, 'journals', `${meta.slug}.enc`);
	if (meta.sealed) unread.push([meta, 'sealed until 2095']);
	else if (!existsSync(path)) unread.push([meta, 'file missing']);
	else {
		try {
			const w = words(await decrypt(path));
			mine.push({ meta, text: w.join(' '), sh: shingles(w), best: null, share: 0 });
		} catch {
			unread.push([meta, 'would not decrypt']);
		}
	}
}

// ── VG side ───────────────────────────────────────────────────────────────
const wanted = new Map(); // shingle -> cwcorella entries holding it
for (const m of mine) for (const s of m.sh) (wanted.get(s) ?? wanted.set(s, []).get(s)).push(m);

const notes = vgNotes();
const matchedVg = new Set();
for (const note of notes) {
	const w = words(note.content);
	const text = w.join(' ');
	const hits = new Map();
	for (const s of shingles(w)) for (const m of wanted.get(s) ?? []) hits.set(m, (hits.get(m) ?? 0) + 1);
	// Entries shorter than one shingle can only be matched whole.
	for (const m of mine) if (m.text && m.text === text) hits.set(m, m.sh.size);
	for (const [m, n] of hits) {
		const share = n / m.sh.size;
		const exact = m.text === text;
		// Prefer an identical note, then the larger share, then a live note over a trashed one.
		const rank = [exact, share, !note.is_deleted];
		const prev = m.best ? [m.exact, m.share, !m.best.is_deleted] : null;
		if (!prev || rank.map(Number) > prev.map(Number)) Object.assign(m, { best: note, share, exact });
	}
}

// ── report ────────────────────────────────────────────────────────────────
const groups = {
	missing: ['Not found on VG', []],
	partial: ['Partly on VG (some text differs or is absent)', []],
	contained: ['All on VG, inside a note that differs', []],
	trashed: ['Only in VG trash', []],
	identical: ['Identical on VG (ignoring formatting)', []],
	empty: ['Empty on cwcorella', []],
};
for (const m of mine) {
	const g = !m.text ? 'empty'
		: !m.best || m.share < 0.3 ? 'missing'
		: m.share < 0.95 ? 'partial'
		: m.best.is_deleted ? 'trashed'
		: m.exact ? 'identical' : 'contained';
	if (g !== 'missing' && g !== 'empty') matchedVg.add(m.best.id);
	groups[g][1].push(m);
}

const sameTitle = new Map(notes.map((n) => [n.title.trim().toLowerCase(), n]));
const line = (m) => {
	const where = (n) => `VG #${n.id} "${n.title}" [${n.category ?? 'no category'}]`;
	let out = `- "${m.meta.title}" (${m.meta.slug})`;
	if (m.best && m.share >= 0.3) out += ` → ${where(m.best)}, ${Math.round(m.share * 100)}% of its text`;
	else {
		const t = sameTitle.get(m.meta.title.trim().toLowerCase());
		if (t) out += ` (same title, different text: ${where(t)})`;
	}
	return out;
};

const live = notes.filter((n) => !n.is_deleted);
const summary = [
	`cwcorella index entries: ${index.length}`,
	...Object.values(groups).map(([name, list]) => `  ${name}: ${list.length}`),
	`  Could not be read: ${unread.length}`,
	`VG journals: ${live.length} live, ${notes.length - live.length} in trash`,
	`VG live journals with no cwcorella match: ${live.filter((n) => !matchedVg.has(n.id)).length}`,
];
const report = [
	'# Journal comparison',
	'',
	'```',
	...summary,
	'```',
	...Object.values(groups).flatMap(([name, list]) => ['', `## ${name} (${list.length})`, '', ...list.map(line)]),
	'',
	`## Could not be read (${unread.length})`,
	'',
	...unread.map(([meta, why]) => `- "${meta.title}" (${meta.slug}): ${why}`),
	'',
].join('\n');

mkdirSync(dirname(OUT), { recursive: true, mode: 0o700 });
writeFileSync(OUT, report, { mode: 0o600 });
console.log(summary.join('\n'));
console.log(`\nTitles are listed in ${OUT}`);
