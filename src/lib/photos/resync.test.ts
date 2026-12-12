import { describe, it, expect } from 'vitest';
import { makeSealer } from './seal.mjs';
import { resyncCapsule, isStale } from './resync';
import { MANIFEST_PATH, shardPath, type Manifest } from './promoteLogic';
import type { PhotoEntry } from './photosLogic';

const mk = (id: string, over: Partial<PhotoEntry> = {}): PhotoEntry => ({
	v: 1, id, taken: '2019-07-04', precision: 'day', dateSource: 'exif', title: id, caption: '', note: '', tags: [], people: [], album: '', place: '',
	favorite: false, author: '', sourceUrl: '', gps: null, camera: null, orig: { name: id, bytes: 1, width: 1, height: 1, sha256: id },
	ar: { display: 'd' + id, original: 'o' + id }, sizes: { display: 2, thumb: 1 }, added: '2026-01-01', ...over
});
/** the same photo as the container reports it */
const live = (e: PhotoEntry, over: Partial<PhotoEntry> = {}): PhotoEntry => ({ ...e, sizes: undefined, added: '2025-12-31', source: 'container', ...over });

async function rig(shards: Record<string, PhotoEntry[]>) {
	const sealer = await makeSealer('k', 'passphrase');
	const seal = async (v: unknown) => JSON.stringify(await sealer.sealDoc(JSON.stringify(v)));
	const files = new Map<string, string>();
	files.set(MANIFEST_PATH, await seal({ v: 1, shards: Object.entries(shards).map(([key, l]) => ({ key, count: l.length })) }));
	for (const [k, l] of Object.entries(shards)) files.set(shardPath(k), await seal(l));
	const commits: string[][] = [];
	const deps = {
		sealer,
		repo: {
			getRaw: async (p: string) => files.get(p) ?? null,
			commit: async (f: { path: string; content: string | Uint8Array }[]) => { commits.push(f.map((x) => x.path).sort()); for (const x of f) files.set(x.path, x.content as string); }
		}
	};
	const open = async <T>(p: string) => JSON.parse(await sealer.openDoc(JSON.parse(files.get(p)!))) as T;
	return { deps, files, commits, open };
}

const a = mk('a'), b = mk('b'), old = mk('c', { taken: '2003-01-01' });

describe('resyncCapsule', () => {
	it('an unchanged photo is not stale and writes nothing', async () => {
		const r = await rig({ '2019': [a] });
		expect(isStale({ ...a, source: 'capsule' }, live(a))).toBe(false);
		expect(await resyncCapsule([live(a)], r.deps)).toEqual([]);
		expect(r.commits).toEqual([]);
	});
	it('takes new tags, keeps what promotion recorded, and writes only the changed shard', async () => {
		const r = await rig({ '2019': [a, b], '2003': [old] });
		const out = await resyncCapsule([live(a, { tags: ['hidden'] }), live(b), live(mk('never'))], r.deps);
		expect(out.map((e) => e.id)).toEqual(['a']);
		expect(r.commits).toEqual([[shardPath('2019'), MANIFEST_PATH].sort()]);
		const s = await r.open<PhotoEntry[]>(shardPath('2019'));
		expect(s.find((e) => e.id === 'a')).toMatchObject({ tags: ['hidden'], sizes: a.sizes, added: a.added, ar: a.ar });
		expect(s.map((e) => e.id).sort()).toEqual(['a', 'b']);
	});
	it('a corrected date moves the record to its new year', async () => {
		const r = await rig({ '2019': [a], '2003': [old] });
		await resyncCapsule([live(a, { taken: '2003-05-05' })], r.deps);
		expect(await r.open<PhotoEntry[]>(shardPath('2019'))).toEqual([]);
		expect((await r.open<PhotoEntry[]>(shardPath('2003'))).map((e) => e.id)).toEqual(['c', 'a']);
		expect((await r.open<Manifest>(MANIFEST_PATH)).shards).toEqual([{ key: '2003', count: 2 }, { key: '2019', count: 0 }]);
	});
	it('writes nothing when any shard cannot be read', async () => {
		const r = await rig({ '2019': [a], '2003': [old] });
		r.files.delete(shardPath('2003'));
		await expect(resyncCapsule([live(a, { tags: ['x'] })], r.deps)).rejects.toThrow(/nothing was written/);
		expect(r.commits).toEqual([]);
	});
});
