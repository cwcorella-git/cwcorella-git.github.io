import { describe, it, expect } from 'vitest';
import { makeSealer } from './seal.mjs';
import { previewPromote, promotePhoto, type PromoteDeps, type Step } from './promote';
import { mergeIntoShard, toCapsuleEntry, shardPath, thumbPath, MANIFEST_PATH, sealedSize, type Manifest } from './promoteLogic';
import type { PhotoEntry } from './photosLogic';
import type { RawPhoto } from './containerLogic';

const bytes = (n: number, v = 7) => new Uint8Array(n).fill(v);
const sha = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join('');

async function entryFor(original: Uint8Array, over: Partial<PhotoEntry> = {}): Promise<PhotoEntry> {
	return {
		v: 1, id: 'abc123', taken: '2019-07-04T15:30:12', precision: 'exact', dateSource: 'exif', title: 'Dock', caption: '', note: '', tags: ['lake'],
		people: [], album: '', place: '', favorite: false, author: '', sourceUrl: '', gps: null, camera: null,
		orig: { name: 'a.jpg', bytes: original.length, width: 1, height: 1, sha256: await sha(original) }, ar: null, added: '2026-11-29', source: 'container', ...over
	};
}

interface Rig { deps: PromoteDeps; log: string[]; repoFiles: Map<string, string | Uint8Array>; uploads: { kind: string; head: string }[] }

async function rig(opts: { original?: Uint8Array; repo?: Record<string, string>; failUpload?: 'original' | 'display'; failCommit?: boolean; failMark?: boolean; balance?: string } = {}): Promise<Rig & { original: Uint8Array; sealer: Awaited<ReturnType<typeof makeSealer>> }> {
	const original = opts.original ?? bytes(5000, 9);
	const sealer = await makeSealer('test passphrase', 'passphrase');
	const log: string[] = [], uploads: Rig['uploads'] = [], repoFiles = new Map<string, string | Uint8Array>(Object.entries(opts.repo ?? {}));
	const stored: Record<string, string> = {};
	const deps: PromoteDeps = {
		sealer,
		container: {
			async blob(_id, kind) { return kind === 'original' ? original : kind === 'display' ? bytes(800, 1) : bytes(90, 2); },
			async uploadSealed(id, kind, b) {
				log.push('upload ' + kind);
				uploads.push({ kind, head: new TextDecoder().decode(b.slice(0, 4)) });
				if (opts.failUpload === kind) throw new Error('turbo said no');
				return { id: stored[kind] ??= 'TX' + kind, reused: false };
			},
			async markPromoted(id, ids) { log.push('mark'); if (opts.failMark) throw new Error('mark failed'); return { id, promoted: { at: 'x', ...ids } } as unknown as RawPhoto; },
			async price(sizes) { return { winc: String(sizes.reduce((a, b) => a + b, 0) * 1000), usd: 0.25 }; },
			async status() { return { configured: true, address: 'ADDR', balanceWinc: opts.balance ?? '999999999999999' }; }
		},
		repo: {
			async getRaw(path) { log.push('read ' + path.split('/').pop()); const v = repoFiles.get(path); return typeof v === 'string' ? v : null; },
			async commit(files) { log.push('commit'); if (opts.failCommit) throw new Error('github down'); for (const f of files) repoFiles.set(f.path, f.content); }
		},
		now: () => new Date('2026-11-29T12:00:00Z')
	};
	return { deps, log, repoFiles, uploads, original, sealer };
}

describe('promotePhoto', () => {
	it('uploads ciphertext, commits thumb + shard + manifest, and records last', async () => {
		const r = await rig();
		const steps: Step[] = [];
		const out = await promotePhoto(await entryFor(r.original), r.deps, (s) => steps.push(s));
		expect(steps).toEqual(['fetch', 'seal', 'upload original', 'upload display', 'commit to repo', 'record']);
		expect(r.uploads.map((u) => u.head)).toEqual(['CWP1', 'CWP1']); // never plaintext
		// order: both uploads before the commit, the commit before the container is told
		expect(r.log.filter((l) => /^(upload|commit|mark)/.test(l))).toEqual(['upload original', 'upload display', 'commit', 'mark']);
		expect([...r.repoFiles.keys()].sort()).toEqual([MANIFEST_PATH, shardPath('2019'), thumbPath('abc123')].sort());
		expect(out.entry.ar).toEqual({ original: 'TXoriginal', display: 'TXdisplay' });
		expect(out.entry.source).toBeUndefined();
	});

	it('what is committed decrypts with the key and says what the photo is', async () => {
		const r = await rig();
		await promotePhoto(await entryFor(r.original), r.deps);
		const shard = JSON.parse(await r.sealer.openDoc(JSON.parse(r.repoFiles.get(shardPath('2019')) as string))) as PhotoEntry[];
		const manifest = JSON.parse(await r.sealer.openDoc(JSON.parse(r.repoFiles.get(MANIFEST_PATH) as string))) as Manifest;
		expect(shard).toHaveLength(1);
		expect(shard[0]).toMatchObject({ id: 'abc123', title: 'Dock', tags: ['lake'], added: '2026-11-29', ar: { original: 'TXoriginal' } });
		expect(manifest.shards).toEqual([{ key: '2019', count: 1 }]);
		const thumb = r.repoFiles.get(thumbPath('abc123')) as Uint8Array;
		expect(new TextDecoder().decode(thumb.slice(0, 4))).toBe('CWP1');
		expect(Array.from(await r.sealer.open(thumb))).toEqual(Array.from(bytes(90, 2)));
	});

	it('adds to an existing shard without losing what is there, and keeps other shards in the manifest', async () => {
		const first = await rig();
		const other = { ...(await entryFor(bytes(10), { id: 'old1', taken: '2019-01-01', title: 'Earlier' })), source: undefined, ar: { display: 'd', original: 'o' } } as PhotoEntry;
		const manifest: Manifest = { v: 1, shards: [{ key: '2019', count: 1 }, { key: '2003', count: 4 }] };
		const r = await rig({ repo: {
			[MANIFEST_PATH]: JSON.stringify(await first.sealer.sealDoc(JSON.stringify(manifest))),
			[shardPath('2019')]: JSON.stringify(await first.sealer.sealDoc(JSON.stringify([other])))
		} });
		// the rig's sealer must be the same key as the one that sealed the fixtures
		(r.deps as { sealer: unknown }).sealer = first.sealer;
		await promotePhoto(await entryFor(r.original), r.deps);
		const shard = JSON.parse(await first.sealer.openDoc(JSON.parse(r.repoFiles.get(shardPath('2019')) as string))) as PhotoEntry[];
		expect(shard.map((e) => e.id)).toEqual(['old1', 'abc123']);
		const m = JSON.parse(await first.sealer.openDoc(JSON.parse(r.repoFiles.get(MANIFEST_PATH) as string))) as Manifest;
		expect(m.shards).toEqual([{ key: '2003', count: 4 }, { key: '2019', count: 2 }]);
	});

	it('a failed upload stops everything: nothing committed, nothing recorded', async () => {
		const r = await rig({ failUpload: 'display' });
		await expect(promotePhoto(await entryFor(r.original), r.deps)).rejects.toThrow('turbo said no');
		expect(r.log).not.toContain('commit');
		expect(r.log).not.toContain('mark');
		expect(r.repoFiles.size).toBe(0);
	});

	it('a failed commit leaves uploads saved: the retry reuses them and finishes', async () => {
		const r = await rig({ failCommit: true });
		await expect(promotePhoto(await entryFor(r.original), r.deps)).rejects.toThrow('github down');
		expect(r.log).not.toContain('mark');
		// the service answers the retry with the same ids (it remembers); here the rig's `stored` map does the same
		const r2 = r; (r2.deps.repo as { commit: unknown }).commit = async (files: { path: string; content: string | Uint8Array }[]) => { for (const f of files) r2.repoFiles.set(f.path, f.content); r2.log.push('commit'); };
		const out = await promotePhoto(await entryFor(r.original), r2.deps);
		expect(out.entry.ar).toEqual({ original: 'TXoriginal', display: 'TXdisplay' });
	});

	it('refuses to overwrite an index it cannot open with this key', async () => {
		const wrong = await makeSealer('some other key', 'passphrase');
		const r = await rig({ repo: {
			[MANIFEST_PATH]: JSON.stringify(await wrong.sealDoc(JSON.stringify({ v: 1, shards: [{ key: '2019', count: 1 }] })))
		} });
		await expect(promotePhoto(await entryFor(r.original), r.deps)).rejects.toThrow(/cannot be opened with this key/);
		expect(r.log).not.toContain('commit');
		expect(r.log).not.toContain('mark');
	});

	it('refuses a container copy that does not match its recorded hash, before uploading anything', async () => {
		const r = await rig();
		const e = await entryFor(r.original); e.orig.sha256 = 'f'.repeat(64);
		await expect(promotePhoto(e, r.deps)).rejects.toThrow(/does not match its recorded hash/);
		expect(r.uploads).toHaveLength(0);
	});

	it('refuses capsule-only and already-promoted photos', async () => {
		const r = await rig();
		await expect(promotePhoto(await entryFor(r.original, { source: 'capsule' }), r.deps)).rejects.toThrow(/container/);
		await expect(promotePhoto(await entryFor(r.original, { ar: { display: 'd', original: 'o' } }), r.deps)).rejects.toThrow(/already/);
	});

	it('a failure while telling the container leaves the repo committed and is safe to retry', async () => {
		const r = await rig({ failMark: true });
		await expect(promotePhoto(await entryFor(r.original), r.deps)).rejects.toThrow('mark failed');
		expect(r.repoFiles.has(thumbPath('abc123'))).toBe(true);
		const r2 = await rig(); (r2.deps as { sealer: unknown }).sealer = r.sealer;
		for (const [k, v] of r.repoFiles) r2.repoFiles.set(k, v);
		await promotePhoto(await entryFor(r.original), r2.deps);
		const shard = JSON.parse(await r.sealer.openDoc(JSON.parse(r2.repoFiles.get(shardPath('2019')) as string))) as PhotoEntry[];
		expect(shard.filter((e) => e.id === 'abc123')).toHaveLength(1); // not duplicated
	});
});

describe('previewPromote', () => {
	it('prices the sealed sizes and checks the balance', async () => {
		const r = await rig({ balance: '1' });
		const e = await entryFor(r.original);
		const p = await previewPromote(e, r.deps);
		expect(p.sizes).toEqual([sealedSize(5000), sealedSize(800)]);
		expect(p.usd).toBe(0.25);
		expect(p.enough).toBe(false);
		expect((await previewPromote(e, (await rig({ original: r.original })).deps)).enough).toBe(true);
	});
	it('reports an unconfigured wallet', async () => {
		const r = await rig();
		(r.deps.container as { status: unknown }).status = async () => ({ configured: false });
		const p = await previewPromote(await entryFor(r.original), r.deps);
		expect(p.wallet.configured).toBe(false);
		expect(p.enough).toBeNull();
	});
});

describe('mergeIntoShard / toCapsuleEntry', () => {
	it('re-promoting replaces the record instead of duplicating it, and undated goes to its own shard', async () => {
		const e = await entryFor(bytes(5), { taken: null, precision: null, dateSource: 'unknown' });
		const cap = toCapsuleEntry(e, { display: 'd', original: 'o' }, { display: 1, thumb: 1 }, new Date('2026-11-29'));
		const a = mergeIntoShard([], null, cap);
		expect(a.key).toBe('undated');
		const b = mergeIntoShard(a.entries, a.manifest, { ...cap, title: 'renamed' });
		expect(b.entries).toHaveLength(1);
		expect(b.entries[0].title).toBe('renamed');
		expect(b.manifest.shards).toEqual([{ key: 'undated', count: 1 }]);
	});
});
