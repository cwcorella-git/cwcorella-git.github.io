// Loading and decrypting the photo capsule in the browser. Everything is decrypted here, with the
// admin's content key; the server only ever holds ciphertext. Format: src/lib/photos/seal.mjs.
import { adminState } from '$lib/admin/state.svelte';
import { makeSealer, type Sealer } from './seal.mjs';
import type { PhotoEntry } from './photosLogic';

const BASE = '/docs/private/photos';
// Arweave gateways, tried in order. Data on Arweave is public ciphertext: any gateway can serve it.
export const GATEWAYS = ['https://arweave.net', 'https://ar-io.net'];
const THUMB_CONCURRENCY = 6;

let _sealer: Sealer | null = null;
let _sealerFor = '';
async function sealer(): Promise<Sealer> {
	const id = adminState.keyMode + ':' + adminState.contentKey;
	if (!_sealer || _sealerFor !== id) { _sealer = await makeSealer(adminState.contentKey, adminState.keyMode); _sealerFor = id; }
	return _sealer;
}

const getBytes = async (url: string, signal?: AbortSignal): Promise<Uint8Array> => {
	const res = await fetch(url, { signal });
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return new Uint8Array(await res.arrayBuffer());
};

/** Ciphertext from Arweave. A `dry:` id comes from a local test run and is not on the network. */
export async function fetchArweave(txid: string, signal?: AbortSignal): Promise<Uint8Array> {
	if (txid.startsWith('dry:')) throw new Error('this copy was never uploaded (test run), so it is only on the machine that promoted it');
	let last = 'no gateway answered';
	for (const g of GATEWAYS) {
		try { return await getBytes(`${g}/${txid}`, signal ?? AbortSignal.timeout(60_000)); }
		catch (e) { last = `${new URL(g).host}: ${e instanceof Error ? e.message : e}`; }
	}
	throw new Error(last);
}

let _status = $state<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle');
let _error = $state('');
let _entries = $state<PhotoEntry[]>([]);

const thumbs = new Map<string, Promise<string>>();
let active = 0;
const waiting: (() => void)[] = [];
const slot = async () => { if (active >= THUMB_CONCURRENCY) await new Promise<void>((r) => waiting.push(r)); active++; };
const release = () => { active--; waiting.shift()?.(); };

export const photoState = {
	get status() { return _status; },
	get error() { return _error; },
	get entries() { return _entries; },

	async load() {
		_status = 'loading'; _error = '';
		try {
			const s = await sealer();
			const mres = await fetch(`${BASE}/manifest.enc`);
			if (mres.status === 404) { _entries = []; _status = 'empty'; return; }
			if (!mres.ok) throw new Error(`manifest: HTTP ${mres.status}`);
			const manifest = JSON.parse(await s.openDoc(await mres.json())) as { shards: { key: string }[] };
			const lists = await Promise.all(manifest.shards.map(async ({ key }) => {
				const r = await fetch(`${BASE}/index-${key}.enc`);
				if (!r.ok) throw new Error(`index-${key}: HTTP ${r.status}`);
				return JSON.parse(await s.openDoc(await r.json())) as PhotoEntry[];
			}));
			_entries = lists.flat();
			_status = _entries.length ? 'ready' : 'empty';
		} catch (e) {
			_error = e instanceof Error && e.name === 'OperationError' ? 'Incorrect content key.' : e instanceof Error ? e.message : 'failed to load photos';
			_status = 'error';
		}
	},

	/** Blob URL of a decrypted thumbnail; cached, and at most a few in flight. */
	thumb(id: string): Promise<string> {
		let p = thumbs.get(id);
		if (!p) {
			p = (async () => {
				await slot();
				try {
					const s = await sealer();
					const img = await s.open(await getBytes(`${BASE}/t/${id}.bin`));
					return URL.createObjectURL(new Blob([img as BlobPart], { type: 'image/webp' }));
				} finally { release(); }
			})();
			p.catch(() => thumbs.delete(id));
			thumbs.set(id, p);
		}
		return p;
	},

	/** Decrypted display copy, from Arweave. */
	async display(e: PhotoEntry, signal?: AbortSignal): Promise<string> {
		const s = await sealer();
		const img = await s.open(await fetchArweave(e.ar.display, signal));
		return URL.createObjectURL(new Blob([img as BlobPart], { type: 'image/webp' }));
	},

	/** Decrypted original, byte-for-byte, checked against the SHA-256 recorded at promotion. */
	async original(e: PhotoEntry): Promise<Uint8Array> {
		const s = await sealer();
		const bytes = await s.open(await fetchArweave(e.ar.original));
		const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource))].map((b) => b.toString(16).padStart(2, '0')).join('');
		if (hash !== e.orig.sha256) throw new Error('the decrypted original does not match its recorded hash');
		return bytes;
	},

	clear() { _entries = []; _status = 'idle'; _error = ''; }
};
