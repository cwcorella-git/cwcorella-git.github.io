// Promote a container photo into the sealed capsule.
//
//   container (full quality)  --seal with the content key, in this browser-->  ciphertext
//   ciphertext  --service-->  Arweave          (permanent, paid; the service holds the wallet)
//   thumb (sealed) + index shard + manifest  --GitHub commit-->  the repo
//   container record  <-- "promoted" + the two Arweave ids
//
// Order is the safety property: nothing is recorded until the uploads succeeded, and the container is told
// last. The service remembers each upload per photo, so a failure at any later step can be retried without
// paying again. The key never leaves the browser; the service only ever receives ciphertext.
import type { Sealer } from './seal.mjs';
import type { PhotoEntry } from './photosLogic';
import type { RawPhoto } from './containerLogic';
import { PHOTOS_DIR, manifestPath, mergeIntoShard, sealedSize, shardPath, thumbPath, toCapsuleEntry, type Manifest } from './promoteLogic';
import { shardKey } from './lib.mjs';

export interface PromoteDeps {
	sealer: Pick<Sealer, 'seal' | 'sealDoc' | 'openDoc'>;
	container: {
		blob(id: string, kind: 'original' | 'display' | 'thumb'): Promise<Uint8Array>;
		uploadSealed(id: string, kind: 'original' | 'display', bytes: Uint8Array): Promise<{ id: string; reused: boolean }>;
		markPromoted(id: string, ids: { display: string; original: string }): Promise<RawPhoto>;
		price(sizes: number[]): Promise<{ winc: string; usd: number | null }>;
		status(): Promise<{ configured: boolean; address?: string; balanceWinc?: string }>;
	};
	repo: {
		getRaw(path: string): Promise<string | null>;
		commit(files: { path: string; content: string | Uint8Array }[], message: string): Promise<void>;
	};
	now: () => Date;
	/** The collection being promoted into; photos when absent. */
	coll?: { repoDir: string; one: string };
}

export type Step = 'fetch' | 'seal' | 'upload original' | 'upload display' | 'commit to repo' | 'record';

export interface Preview {
	sizes: number[]; bytes: number; winc: string; usd: number | null;
	wallet: { configured: boolean; address?: string; balanceWinc?: string };
	enough: boolean | null; // null = balance unknown
}

/** What promoting would cost, before anything is uploaded. Fetches only the (small) display copy. */
export async function previewPromote(entry: PhotoEntry, deps: PromoteDeps): Promise<Preview> {
	const display = await deps.container.blob(entry.id, 'display');
	const sizes = [sealedSize(entry.orig.bytes), sealedSize(display.length)];
	const [price, wallet] = await Promise.all([deps.container.price(sizes), deps.container.status()]);
	const enough = wallet.configured && wallet.balanceWinc !== undefined ? BigInt(wallet.balanceWinc) >= BigInt(price.winc) : null;
	return { sizes, bytes: sizes[0] + sizes[1], winc: price.winc, usd: price.usd, wallet, enough };
}

const sha256hex = async (b: Uint8Array) =>
	[...new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join('');

export async function promotePhoto(entry: PhotoEntry, deps: PromoteDeps, onStep: (s: Step) => void = () => {}): Promise<{ entry: PhotoEntry; raw: RawPhoto }> {
	if (entry.source !== 'container') throw new Error('only a photo in the container can be promoted');
	if (entry.ar) throw new Error('this photo is already on Arweave');
	const { container, repo, sealer } = deps;

	onStep('fetch');
	const [original, display, thumb] = await Promise.all([
		container.blob(entry.id, 'original'), container.blob(entry.id, 'display'), container.blob(entry.id, 'thumb')
	]);
	// The container must hand back exactly what was dropped; a damaged copy must never become the permanent one.
	if ((await sha256hex(original)) !== entry.orig.sha256) throw new Error('the container copy does not match its recorded hash; nothing was uploaded');

	onStep('seal');
	const [sOriginal, sDisplay, sThumb] = await Promise.all([sealer.seal(original), sealer.seal(display), sealer.seal(thumb)]);

	onStep('upload original');
	const up1 = await container.uploadSealed(entry.id, 'original', sOriginal);
	onStep('upload display');
	const up2 = await container.uploadSealed(entry.id, 'display', sDisplay);
	const ar = { original: up1.id, display: up2.id };

	onStep('commit to repo');
	// Read the repo, not the deployed site: the site lags a push by minutes, and the index must be built on the latest.
	const dir = deps.coll?.repoDir ?? PHOTOS_DIR;
	const key = shardKey(entry.taken);
	let manifest: Manifest | null = null, shard: PhotoEntry[] = [];
	try {
		const mText = await repo.getRaw(manifestPath(dir));
		if (mText) manifest = JSON.parse(await sealer.openDoc(JSON.parse(mText))) as Manifest;
		const sText = manifest?.shards.some((s) => s.key === key) ? await repo.getRaw(shardPath(key, dir)) : null;
		if (sText) shard = JSON.parse(await sealer.openDoc(JSON.parse(sText))) as PhotoEntry[];
	} catch {
		// Writing over an index we cannot read would destroy it. The uploads are recorded, so a retry costs nothing.
		throw new Error('the existing capsule index cannot be opened with this key; nothing was written to the repo (uploads are saved, retrying costs nothing)');
	}
	const cap = toCapsuleEntry(entry, ar, { display: sDisplay.length, thumb: sThumb.length }, deps.now());
	const merged = mergeIntoShard(shard, manifest, cap);
	await repo.commit([
		{ path: thumbPath(entry.id, dir), content: sThumb },
		{ path: shardPath(merged.key, dir), content: JSON.stringify(await sealer.sealDoc(JSON.stringify(merged.entries))) },
		{ path: manifestPath(dir), content: JSON.stringify(await sealer.sealDoc(JSON.stringify(merged.manifest))) }
	], `${deps.coll?.one ?? 'photo'}s: promote ${entry.id}`);

	onStep('record');
	const raw = await container.markPromoted(entry.id, ar);
	return { entry: cap, raw };
}
