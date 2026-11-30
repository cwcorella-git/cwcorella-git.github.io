// Pure parts of promoting a photo into the sealed capsule: the index record and the shard merge.
// The capsule layout is shared with scripts/photos/promote.mjs (the local-folder route); keep them identical.
import { shardKey } from './lib.mjs';
import type { PhotoEntry } from './photosLogic';

export const PHOTOS_DIR = 'static/docs/private/photos';
// `dir` is the collection's repo folder (photos by default; memes use their own).
export const thumbPath = (id: string, dir = PHOTOS_DIR) => `${dir}/t/${id}.bin`;
export const shardPath = (key: string, dir = PHOTOS_DIR) => `${dir}/index-${key}.enc`;
export const manifestPath = (dir = PHOTOS_DIR) => `${dir}/manifest.enc`;
export const MANIFEST_PATH = manifestPath();

export interface Manifest { v: 1; shards: { key: string; count: number }[] }

/** The index record for a promoted photo: the container entry, marked as sealed, without page-only fields. */
export function toCapsuleEntry(
	e: PhotoEntry, ar: { display: string; original: string }, sizes: { display: number; thumb: number }, at: Date
): PhotoEntry {
	const { source: _source, ...rest } = e;
	return { ...rest, ar, sizes, added: at.toISOString().slice(0, 10) };
}

const byTime = (a: PhotoEntry, b: PhotoEntry) => (a.taken ?? '').localeCompare(b.taken ?? '') || a.id.localeCompare(b.id);

/**
 * Put `entry` into the shard for its date. `shard` is that shard's current contents (any record with the same
 * id is replaced, so promoting twice never duplicates). The manifest gets the shard's new count, adding the
 * key if the shard is new. Returns what to write; other shards are untouched.
 */
export function mergeIntoShard(shard: PhotoEntry[], manifest: Manifest | null, entry: PhotoEntry): { key: string; entries: PhotoEntry[]; manifest: Manifest } {
	const key = shardKey(entry.taken);
	const entries = [...shard.filter((x) => x.id !== entry.id), entry].sort(byTime);
	const shards = new Map((manifest?.shards ?? []).map((s) => [s.key, s.count]));
	shards.set(key, entries.length);
	return {
		key, entries,
		manifest: { v: 1, shards: [...shards].map(([k, count]) => ({ key: k, count })).sort((a, b) => a.key.localeCompare(b.key)) }
	};
}

/** Sealed size of a plaintext of n bytes: CWP1 header (33) + AES-GCM tag (16). */
export const sealedSize = (n: number) => n + 33 + 16;

// ── money, for the confirm panel ──
export const WINC_PER_CREDIT = 1e12;
export const credits = (winc: string | bigint): string => {
	const c = Number(winc) / WINC_PER_CREDIT;
	return c >= 1 ? c.toFixed(3) : c === 0 ? '0' : c.toPrecision(2);
};
/** Dollars for an amount of winc, using the price quote as the exchange rate; null if there is no usable quote. */
export function usdFor(winc: string | bigint, quote: { winc: string; usd: number | null }): number | null {
	const q = Number(quote.winc);
	return quote.usd !== null && q > 0 ? (Number(winc) / q) * quote.usd : null;
}
export const dollars = (usd: number | null): string => (usd === null ? '' : usd < 0.01 ? '< $0.01' : `$${usd.toFixed(usd < 1 ? 3 : 2)}`);
