// The drop-and-upload queue. Shape borrowed from the VG gallery's upload processor: files queue,
// a few upload at a time, each reports progress, failures can be retried, finished rows can be cleared.
import { acceptFiles } from './containerLogic';
import { describeContainerError, type ContainerApi } from './containerApi';
import type { RawPhoto } from './containerLogic';

export interface QueueItem {
	key: number; file: File; name: string;
	status: 'queued' | 'uploading' | 'done' | 'duplicate' | 'error';
	progress: number; error: string;
}

export type UploadQueue = ReturnType<typeof makeUploadQueue>;

/** One drop-and-upload queue per collection, uploading through that collection's container client. */
export function makeUploadQueue(api: ContainerApi, kind: 'image' | 'audio' = 'image') {
	const CONCURRENCY = 3;
	let _items = $state<QueueItem[]>([]);
	let running = 0;
	let nextKey = 1;
	let onPhoto: (raw: RawPhoto) => void = () => {};

	const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
	const patch = (key: number, p: Partial<QueueItem>) => { _items = _items.map((i) => (i.key === key ? { ...i, ...p } : i)); };

	async function run(item: QueueItem) {
		patch(item.key, { status: 'uploading', progress: 0, error: '' });
		try {
			const { photo, duplicate } = await api.upload(item.file, (f) => patch(item.key, { progress: f }));
			onPhoto(photo);
			patch(item.key, { status: duplicate ? 'duplicate' : 'done', progress: 1 });
		} catch (e) {
			patch(item.key, { status: 'error', error: describeContainerError(e) });
		}
	}

	function pump() {
		while (running < CONCURRENCY) {
			const next = _items.find((i) => i.status === 'queued');
			if (!next) return;
			patch(next.key, { status: 'uploading' }); // claim it before the async work starts
			running++;
			run(next).finally(() => { running--; pump(); });
		}
	}

	return {
		get items() { return _items; },
		get active() { return _items.some((i) => i.status === 'queued' || i.status === 'uploading'); },
		get counts() {
			const c = { queued: 0, uploading: 0, done: 0, duplicate: 0, error: 0 };
			for (const i of _items) c[i.status]++;
			return c;
		},
		/** Called with each stored photo so the grid can show it at once. */
		onPhoto(fn: (raw: RawPhoto) => void) { onPhoto = fn; },
		/** Queue files; returns the ones refused (wrong type, empty, too big) so the page can say so. */
		add(files: File[]): { name: string; reason: string }[] {
			const { ok, rejected } = acceptFiles(files, kind);
			// Only a file still waiting or uploading is skipped (a double drop). A finished one goes through again,
			// so the server can answer "already there" instead of the page silently doing nothing.
			const fresh = ok.filter((f) => !_items.some((i) => (i.status === 'queued' || i.status === 'uploading') && same(i.file, f)));
			_items = [..._items, ...fresh.map((file): QueueItem => ({ key: nextKey++, file, name: file.name, status: 'queued', progress: 0, error: '' }))];
			pump();
			return rejected;
		},
		retry(key: number) { patch(key, { status: 'queued', error: '', progress: 0 }); pump(); },
		retryAll() { _items = _items.map((i) => (i.status === 'error' ? { ...i, status: 'queued', error: '', progress: 0 } : i)); pump(); },
		clearFinished() { _items = _items.filter((i) => i.status === 'queued' || i.status === 'uploading' || i.status === 'error'); }
	};
}
