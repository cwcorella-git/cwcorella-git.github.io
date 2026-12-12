// Bring the sealed index up to date with edits made after promotion (tags, text, dates). Only the encrypted
// index in the repo is rewritten: nothing goes to Arweave, nothing is paid for, and the images are untouched.
import type { PhotoEntry } from './photosLogic';
import type { PromoteDeps } from './promote';
import { shardKey } from './lib.mjs';
import { PHOTOS_DIR, manifestPath, mergeIntoShard, shardPath, type Manifest } from './promoteLogic';

/** What the index keeps from promotion time; everything else follows the container. */
export function resealedEntry(sealed: PhotoEntry, current: PhotoEntry): PhotoEntry {
	const { source: _a, ...now } = current;
	const { source: _b, ...was } = sealed;
	return { ...now, ar: was.ar, sizes: was.sizes, added: was.added };
}

const stable = (v: unknown): string =>
	JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

/** True when the sealed record no longer says what the container says. */
export function isStale(sealed: PhotoEntry, current: PhotoEntry): boolean {
	const { source: _s, ...was } = sealed;
	return stable(was) !== stable(resealedEntry(sealed, current));
}

/**
 * Rewrite the records of `current` (container entries) that are already in the repo's index. Reads the repo,
 * not the deployed site. Records it does not find are left alone; only shards that change are written.
 * Returns the records that were rewritten.
 */
export async function resyncCapsule(current: PhotoEntry[], deps: Pick<PromoteDeps, 'sealer' | 'repo' | 'coll'>): Promise<PhotoEntry[]> {
	const { repo, sealer } = deps;
	const dir = deps.coll?.repoDir ?? PHOTOS_DIR;
	const read = async <T>(path: string): Promise<T> => {
		const text = await repo.getRaw(path);
		if (!text) throw new Error('missing');
		return JSON.parse(await sealer.openDoc(JSON.parse(text))) as T;
	};
	let manifest: Manifest;
	const shards = new Map<string, PhotoEntry[]>();
	try {
		manifest = await read<Manifest>(manifestPath(dir));
		for (const { key } of manifest.shards) shards.set(key, await read<PhotoEntry[]>(shardPath(key, dir)));
	} catch {
		// a partly read index must never be written back
		throw new Error('the capsule index cannot be read with this key; nothing was written');
	}

	const changed: PhotoEntry[] = [];
	const touched = new Set<string>();
	for (const cur of current) {
		const from = [...shards].find(([, list]) => list.some((e) => e.id === cur.id));
		if (!from) continue;
		const [oldKey, list] = from;
		const sealed = list.find((e) => e.id === cur.id)!;
		if (!isStale(sealed, cur)) continue;
		const next = resealedEntry(sealed, cur);
		// a corrected date can move it to another year
		const without = list.filter((e) => e.id !== cur.id);
		shards.set(oldKey, without);
		manifest = { v: 1, shards: manifest.shards.map((s) => (s.key === oldKey ? { key: oldKey, count: without.length } : s)) };
		const merged = mergeIntoShard(shards.get(shardKey(next.taken)) ?? [], manifest, next);
		shards.set(merged.key, merged.entries);
		manifest = merged.manifest;
		touched.add(oldKey).add(merged.key);
		changed.push(next);
	}
	if (!changed.length) return [];

	const seal = async (v: unknown) => JSON.stringify(await sealer.sealDoc(JSON.stringify(v)));
	const files = [{ path: manifestPath(dir), content: await seal(manifest) }];
	for (const key of touched) files.push({ path: shardPath(key, dir), content: await seal(shards.get(key)) });
	await repo.commit(files, `${deps.coll?.one ?? 'photo'}s: update sealed index (${changed.length})`);
	return changed;
}
