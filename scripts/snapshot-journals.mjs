/**
 * Writes the encrypted snapshot of VG's journals into this repo and pushes it.
 * Runs daily on the workstation (journal-snapshot.timer). It holds only the public
 * key, so it cannot read what it wrote; nothing is typed and no secret is stored.
 *
 *   node scripts/snapshot-journals.mjs            commit and push what changed
 *   node scripts/snapshot-journals.mjs --dry-run  count only; write nothing
 *
 * It works in its own clone (~/.local/share/journal-snapshot/repo), never in a
 * working tree somebody is editing. Test flags: --repo <dir> --state <dir>
 * --notes <json file> (with --repo, git is not touched).
 */
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { VG_DIR, importPublic, seal } from '../src/lib/journals/capsule.ts';
import { scanForSecrets } from '../src/lib/journals/secretScan.ts';

const opt = (name) => {
	const i = process.argv.indexOf(`--${name}`);
	return i > -1 ? process.argv[i + 1] : null;
};
const dry = process.argv.includes('--dry-run');
const state = opt('state') ?? join(homedir(), '.local/share/journal-snapshot');
const testRepo = opt('repo');
const repo = testRepo ?? join(state, 'repo');
const REMOTE = 'https://github.com/cwcorella-git/cwcorella-git.github.io.git';

const git = (...args) =>
	execFileSync('git', ['-C', repo, '-c', 'credential.helper=!gh auth git-credential', ...args], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	});

function refresh() {
	if (testRepo) return;
	if (!existsSync(join(repo, '.git'))) {
		mkdirSync(state, { recursive: true, mode: 0o700 });
		execFileSync('git', ['-c', 'credential.helper=!gh auth git-credential', 'clone', '--depth=1', REMOTE, repo], { stdio: 'ignore' });
	}
	git('fetch', '--depth=1', 'origin', 'main');
	git('reset', '--hard', 'FETCH_HEAD');
	git('clean', '-fdq', VG_DIR);
}

function fromDatabase() {
	const sql = `select json_build_object(
		'notes', (select coalesce(json_agg(t), '[]') from (
			select id, title, content, category_id, created_at, updated_at from wiki.notes
			where kind = 'journal' and not coalesce(is_deleted, false) order by id) t),
		'categories', (select coalesce(json_agg(c), '[]') from (
			select c.id, c.name, l.type = 'note' as writable from wiki.note_categories c
			join wiki.note_collections l on l.id = c.collection_id
			where c.kind = 'journal' order by c.sort_order, c.name) c))`;
	return execFileSync(
		'docker',
		['exec', 'veritable-games-postgres', 'psql', '-U', 'postgres', '-d', 'veritable_games', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql],
		{ encoding: 'utf8', maxBuffer: 1024 ** 3 }
	);
}

const sha = (s) => createHash('sha256').update(s).digest('hex');
const readJson = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);

async function run() {
	refresh();
	const vg = join(repo, VG_DIR);
	const pubPath = join(vg, 'public.json');
	if (!existsSync(pubPath)) {
		console.log('waiting: no public key yet. Open cwcorella.com/journals in admin mode once.');
		return;
	}
	const { spki } = readJson(pubPath);
	const publicKey = await importPublic(spki);
	const keyId = sha(spki).slice(0, 16);

	const { notes, categories } = JSON.parse(opt('notes') ? readFileSync(opt('notes'), 'utf8') : fromDatabase());
	const statePath = join(state, 'state.json');
	const last = readJson(statePath, { keyId: null, files: {}, index: null });
	// An empty or truncated database must not wipe the snapshot.
	const before = Object.keys(last.files).length;
	if (notes.length < before / 2) throw new Error(`refusing: ${notes.length} notes, ${before} last time`);

	const decisions = readJson(join(vg, 'decisions.json'), {});
	const nextFiles = {};
	const items = [];
	const held = [];
	const writes = new Map();
	for (const n of notes) {
		const prior = last.files[n.id];
		const file = prior?.file ?? `${randomBytes(16).toString('hex')}.bin`;
		const hash = sha(JSON.stringify([n.title, n.category_id, n.content ?? '']));
		const ref = `${file.slice(0, 32)}@${n.updated_at}`;
		nextFiles[n.id] = { file, hash };
		const reasons = scanForSecrets(`${n.title}\n${n.content ?? ''}`);
		const decision = decisions[ref] ?? null;
		if (reasons.length && decision !== 'include') {
			held.push({ id: n.id, title: n.title, ref, reasons, decision });
			continue;
		}
		items.push({ id: n.id, file, title: n.title, category_id: n.category_id, created_at: n.created_at, updated_at: n.updated_at, ...(reasons.length ? { reasons } : {}) });
		if (prior?.hash !== hash || last.keyId !== keyId || !existsSync(join(vg, 'n', file))) writes.set(file, n);
	}

	const keep = new Set(items.map((i) => i.file));
	const present = existsSync(join(vg, 'n')) ? readdirSync(join(vg, 'n')) : [];
	const stale = present.filter((f) => !keep.has(f));
	const indexDigest = sha(JSON.stringify([items, categories, held]));
	const indexChanged = indexDigest !== last.index || last.keyId !== keyId || !existsSync(join(vg, 'index.bin'));

	const summary = `${notes.length} journals: ${writes.size} to write, ${stale.length} to remove, ${held.length} held (${held.filter((h) => !h.decision).length} awaiting a decision)`;
	console.log(summary);
	if (dry) return;
	if (!writes.size && !stale.length && !indexChanged) return console.log('nothing changed');

	mkdirSync(join(vg, 'n'), { recursive: true });
	for (const [file, n] of writes) {
		writeFileSync(join(vg, 'n', file), await seal(publicKey, { id: n.id, title: n.title, content: n.content ?? '' }));
	}
	for (const f of stale) rmSync(join(vg, 'n', f));
	writeFileSync(join(vg, 'index.bin'), await seal(publicKey, { generated: new Date().toISOString(), items, categories, held }));

	if (!testRepo) {
		git('add', '-A', VG_DIR);
		git('-c', 'user.name=journal-snapshot', '-c', 'user.email=journal-snapshot@localhost',
			'commit', '-qm', `journals: snapshot (${writes.size} written, ${stale.length} removed)`);
		git('push', '-q', 'origin', 'HEAD:main'); // never forced: a race fails and the next run retries
		console.log('pushed');
	}
	mkdirSync(state, { recursive: true, mode: 0o700 });
	writeFileSync(statePath, JSON.stringify({ keyId, files: nextFiles, index: indexDigest }), { mode: 0o600 });
}

await run();
