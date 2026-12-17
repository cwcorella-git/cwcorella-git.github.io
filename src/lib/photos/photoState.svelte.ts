// What the /photos page shows: the private container (library-api, editable, full quality) merged
// with the sealed capsule (repo index + Arweave, read-only). A photo promoted from the container
// appears once, as the container's copy with its Arweave ids attached.
import { adminState } from '$lib/admin/state.svelte';
import { makeSealer, type Sealer } from './seal.mjs';
import type { PhotoEntry } from './photosLogic';
import { makeContainerApi, describeContainerError } from './containerApi';
import { PHOTOS, MEMES, AVATARS, MUSIC, type Collection } from './collections';
import { isStale } from './resync';
import { makeUploadQueue } from './uploadQueue.svelte';
import { containerToEntry, retagBody, type RawPhoto, type EditableUser } from './containerLogic';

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

/** The sealer for the current admin key (the same one that opens the capsule). */
export const getSealer = sealer;

export type PhotoState = ReturnType<typeof makePhotoState>;

/** What a collection's page shows: its container merged with its sealed capsule. One of these per collection. */
export function makePhotoState(coll: Collection) {
	const api = makeContainerApi(coll);
	type Part = 'idle' | 'loading' | 'ready' | 'error';
	let _container = $state<PhotoEntry[]>([]);
	let _containerState = $state<Part>('idle');
	let _containerError = $state('');
	let _capsule = $state<PhotoEntry[]>([]);
	let _capsuleState = $state<Part>('idle');
	let _capsuleError = $state('');
	// The container's raw records, kept so an edit form can show the manual date separately from the resolved one.
	let _raw = $state<Record<string, RawPhoto>>({});

	const _entries = $derived.by(() => {
		const have = new Set(_container.map((e) => e.id));
		return [..._container, ..._capsule.filter((e) => !have.has(e.id))];
	});

	// promoted photos edited since: the sealed index still says what it said before
	const _stale = $derived.by(() => {
		const sealed = new Map(_capsule.map((e) => [e.id, e]));
		return _container.filter((e) => { const s = sealed.get(e.id); return !!s && isStale(s, e); });
	});

	const thumbs = new Map<string, Promise<string>>();
	let active = 0;
	const waiting: (() => void)[] = [];
	const slot = async () => { if (active >= THUMB_CONCURRENCY) await new Promise<void>((r) => waiting.push(r)); active++; };
	const release = () => { active--; waiting.shift()?.(); };

	function putRaw(r: RawPhoto) {
		_raw = { ..._raw, [r.id]: r };
		const e = containerToEntry(r);
		const i = _container.findIndex((x) => x.id === r.id);
		_container = i < 0 ? [..._container, e] : _container.map((x, k) => (k === i ? e : x));
	}

	async function loadContainer() {
		_containerState = 'loading'; _containerError = '';
		try {
			const rows = await api.list();
			_raw = Object.fromEntries(rows.map((r) => [r.id, r]));
			_container = rows.map(containerToEntry);
			_containerState = 'ready';
		} catch (e) {
			_containerError = describeContainerError(e);
			_containerState = 'error';
		}
	}

	async function loadCapsule() {
		_capsuleState = 'loading'; _capsuleError = '';
		try {
			const s = await sealer();
			const mres = await fetch(`${coll.dir}/manifest.enc`);
			if (mres.status === 404) { _capsule = []; _capsuleState = 'ready'; return; }
			if (!mres.ok) throw new Error(`manifest: HTTP ${mres.status}`);
			const manifest = JSON.parse(await s.openDoc(await mres.json())) as { shards: { key: string }[] };
			const lists = await Promise.all(manifest.shards.map(async ({ key }) => {
				const r = await fetch(`${coll.dir}/index-${key}.enc`);
				if (!r.ok) throw new Error(`index-${key}: HTTP ${r.status}`);
				return JSON.parse(await s.openDoc(await r.json())) as PhotoEntry[];
			}));
			_capsule = lists.flat().map((e) => ({ ...e, source: 'capsule' as const }));
			_capsuleState = 'ready';
		} catch (e) {
			_capsuleError = e instanceof Error && e.name === 'OperationError' ? 'Incorrect content key for the sealed capsule.' : e instanceof Error ? e.message : 'failed to load the sealed capsule';
			_capsuleState = 'error';
		}
	}

	return {
		api,
		/** this collection's drop-and-upload queue */
		queue: makeUploadQueue(api, coll.kind),
		get entries() { return _entries; },
		/** loading until both sources have answered; after that, errors are shown but never hide what did load. */
		get loading() { return _containerState === 'idle' || _containerState === 'loading' || _capsuleState === 'idle' || _capsuleState === 'loading'; },
		get started() { return _containerState !== 'idle' || _capsuleState !== 'idle'; },
		get containerError() { return _containerError; },
		get capsuleError() { return _capsuleError; },
		get containerOk() { return _containerState === 'ready'; },

		async load() {
			await Promise.all([loadContainer(), loadCapsule()]);
		},
		get staleSealed() { return _stale; },
		applyResynced(entries: PhotoEntry[]) {
			const next = new Map(entries.map((e) => [e.id, { ...e, source: 'capsule' as const }]));
			_capsule = _capsule.map((e) => next.get(e.id) ?? e);
		},
		raw(id: string): RawPhoto | undefined { return _raw[id]; },

		/** An uploaded (or re-uploaded) photo, shown at once. */
		addUploaded(r: RawPhoto) { putRaw(r); },

		/** A photo just sealed to Arweave: the container's record now carries the ids, and the capsule gains its entry. */
		applyPromoted(raw: RawPhoto, capsuleEntry: PhotoEntry) {
			putRaw(raw);
			_capsule = [..._capsule.filter((e) => e.id !== capsuleEntry.id), { ...capsuleEntry, source: 'capsule' as const }];
		},

		async save(id: string, body: EditableUser) { putRaw(await api.update(id, body)); },
		/** Add/remove tags on many container photos, a few at a time. One failure does not stop the rest. */
		async retag(ids: string[], add: string[], remove: string[]): Promise<{ changed: number; failed: string[]; error: string }> {
			const todo = [...ids];
			const failed: string[] = [];
			let changed = 0, error = '';
			const worker = async () => {
				for (let id = todo.shift(); id; id = todo.shift()) {
					const r = _raw[id];
					if (!r) continue;
					const body = retagBody(r, containerToEntry(r).tags, add, remove);
					if (!body) continue;
					try { putRaw(await api.update(id, body)); changed++; }
					catch (e) { failed.push(id); error = describeContainerError(e); }
				}
			};
			await Promise.all([worker(), worker(), worker()]);
			return { changed, failed, error };
		},
		async trash(id: string) {
			await api.trash(id);
			_container = _container.filter((e) => e.id !== id);
			const { [id]: _gone, ...rest } = _raw; _raw = rest;
		},

		/** Blob URL of a decrypted/served thumbnail; cached, and at most a few in flight. */
		thumb(id: string, source: 'container' | 'capsule' = 'capsule'): Promise<string> {
			const key = source + ':' + id;
			let p = thumbs.get(key);
			if (!p) {
				p = (async () => {
					await slot();
					try {
						if (source === 'container') return URL.createObjectURL(await api.fileBlob(id, 'thumb'));
						const s = await sealer();
						const img = await s.open(await getBytes(`${coll.dir}/t/${id}.bin`));
						return URL.createObjectURL(new Blob([img as BlobPart], { type: 'image/webp' }));
					} finally { release(); }
				})();
				p.catch(() => thumbs.delete(key));
				thumbs.set(key, p);
			}
			return p;
		},

		/** The viewing copy: from the container if it has one there, else decrypted from Arweave. */
		async display(e: PhotoEntry, signal?: AbortSignal): Promise<string> {
			if (e.source === 'container') return URL.createObjectURL(await api.fileBlob(e.id, 'display', signal));
			if (!e.ar) throw new Error('no viewing copy');
			const s = await sealer();
			const img = await s.open(await fetchArweave(e.ar.display, signal));
			return URL.createObjectURL(new Blob([img as BlobPart], { type: 'image/webp' }));
		},

		/** A streaming link to the original (container only); `download` asks the browser to save it. */
		async stream(id: string, download = false): Promise<string> {
			return (await api.streamUrl(id)) + (download ? '&download=1' : '');
		},

		/** The original, byte-for-byte, checked against its recorded SHA-256. */
		async original(e: PhotoEntry): Promise<Uint8Array> {
			let bytes: Uint8Array;
			if (e.source === 'container') bytes = new Uint8Array(await (await api.fileBlob(e.id, 'original')).arrayBuffer());
			else {
				if (!e.ar) throw new Error('no original');
				bytes = await (await sealer()).open(await fetchArweave(e.ar.original));
			}
			const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource))].map((b) => b.toString(16).padStart(2, '0')).join('');
			if (hash !== e.orig.sha256) throw new Error('the original does not match its recorded hash');
			return bytes;
		},

		clear() { _container = []; _capsule = []; _raw = {}; _containerState = 'idle'; _capsuleState = 'idle'; _containerError = ''; _capsuleError = ''; }
	};
}


export const photoState = makePhotoState(PHOTOS);
export const memeState = makePhotoState(MEMES);
export const avatarState = makePhotoState(AVATARS);
export const musicState = makePhotoState(MUSIC);
export const stateFor = (c: Collection): PhotoState => (c.id === 'memes' ? memeState : c.id === 'avatars' ? avatarState : c.id === 'music' ? musicState : photoState);
