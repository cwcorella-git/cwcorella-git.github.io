// Client for the private photo container (library-api /photos). Same base URL, bearer token and
// error vocabulary as the library client: AuthError, OfflineError, ApiError.
import { env } from '$env/dynamic/public';
import { adminState } from '$lib/admin/state.svelte';
import { ApiError, AuthError, OfflineError } from '$lib/library/api';
import type { EditableUser, RawPhoto } from './containerLogic';
import { PHOTOS, type Collection } from './collections';

const base = () => (env.PUBLIC_LIBRARY_API_URL || 'https://library-api.cwcorella.com').replace(/\/$/, '');

function auth(): Record<string, string> {
	const t = adminState.libraryToken;
	if (!t) throw new AuthError('No library token set. Add it in admin settings.');
	return { Authorization: 'Bearer ' + t };
}

async function check(res: Response): Promise<Response> {
	if (res.status === 401) throw new AuthError();
	if (!res.ok) {
		let detail: string | undefined;
		try { detail = (await res.json())?.detail; } catch { /* not json */ }
		throw new ApiError(res.status, typeof detail === 'string' ? detail : undefined);
	}
	return res;
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
	let res: Response;
	try {
		res = await fetch(base() + path, { ...init, headers: { ...auth(), ...(init.headers as Record<string, string>) }, credentials: 'omit' });
	} catch (e) {
		if (e instanceof AuthError) throw e;
		throw new OfflineError();
	}
	return check(res);
}

// Under Cloudflare's 100 MB request limit, small enough that a dropped phone connection loses little.
export const CHUNK_BYTES = 32 * 1024 * 1024;

const json = (body: unknown): RequestInit => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** A sentence the page can show, for each way this can fail. */
export function describeContainerError(e: unknown): string {
	if (e instanceof AuthError) return e.message === 'Authentication failed.' ? 'The library token was refused. Update it in admin settings.' : e.message;
	if (e instanceof OfflineError) return 'Cannot reach the photo container (the library service may be down).';
	if (e instanceof ApiError) {
		if (e.status === 404) return 'The library service has not been updated with the photo container yet.';
		if (e.status === 503) return 'The photo container is not configured on the server.';
		return e.detail ? `Photo container: ${e.detail}` : `Photo container error ${e.status}.`;
	}
	return e instanceof Error ? e.message : 'Photo container failed.';
}

export type ContainerApi = ReturnType<typeof makeContainerApi>;

/** The container client for one collection (photos or memes): same routes under its own prefix. */
export function makeContainerApi(coll: Collection = PHOTOS) {
	const P = coll.api;
	const containerApi = {
	async list(): Promise<RawPhoto[]> {
		return (await (await call(P)).json()).photos;
	},
	async update(id: string, body: EditableUser): Promise<RawPhoto> {
		return (await call(`${P}/${id}`, { method: 'PUT', ...json(body) })).json();
	},
	async trash(id: string): Promise<RawPhoto> {
		return (await call(`${P}/${id}/trash`, { method: 'POST' })).json();
	},
	async restore(id: string): Promise<RawPhoto> {
		return (await call(`${P}/${id}/restore`, { method: 'POST' })).json();
	},
	/** thumb | display | original. Needs the token, so it is fetched, not an <img src>. */
	async fileBlob(id: string, kind: 'thumb' | 'display' | 'original', signal?: AbortSignal): Promise<Blob> {
		return (await call(`${P}/${id}/${kind}`, { signal })).blob();
	},
	async bytes(id: string, kind: 'thumb' | 'display' | 'original'): Promise<Uint8Array> {
		return new Uint8Array(await (await containerApi.fileBlob(id, kind)).arrayBuffer());
	},
	/** Sealed (CWP1) ciphertext to Arweave via the service. The service refuses anything else, and remembers
	 * what it already uploaded per photo, so asking again returns the same id and spends nothing. */
	async uploadSealed(id: string, kind: 'original' | 'display', bytes: Uint8Array): Promise<{ id: string; reused: boolean }> {
		return (await call(`${P}/${id}/arweave/${kind}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes as BodyInit })).json();
	},
	/** A signed link an <audio> or <video> element can stream from (it cannot send the token). */
	async streamUrl(id: string): Promise<string> {
		return base() + (await (await call(`${P}/${id}/stream-url`, { method: 'POST' })).json()).url;
	},
	async markPromoted(id: string, ids: { display: string; original: string }): Promise<RawPhoto> {
		return (await call(`${P}/${id}/promoted`, { method: 'PUT', ...json(ids) })).json();
	},
	async arweavePrice(sizes: number[]): Promise<{ winc: string; usd: number | null }> {
		return (await call('/arweave/price', { method: 'POST', ...json({ sizes }) })).json();
	},
	async arweaveStatus(): Promise<{ configured: boolean; address?: string; balanceWinc?: string }> {
		return (await call('/arweave/status')).json();
	},
	/** Small files go as one request; large ones in pieces that resume if the same file is chosen again. */
	async upload(file: File, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<{ photo: RawPhoto; duplicate: boolean }> {
		const qs = new URLSearchParams({ name: file.name, mtime: String(file.lastModified) });
		if (file.size <= CHUNK_BYTES) return send('POST', `${P}?${qs}`, file, onProgress, signal);
		qs.set('size', String(file.size));
		const { uploadId, offset } = await (await call(`${P}/uploads?${qs}`, { method: 'POST', signal })).json();
		for (let at = offset as number; at < file.size; at += CHUNK_BYTES) {
			const piece = file.slice(at, at + CHUNK_BYTES);
			await send('PUT', `${P}/uploads/${uploadId}?offset=${at}`, piece, (f) => onProgress((at + f * piece.size) / file.size), signal);
		}
		return (await call(`${P}/uploads/${uploadId}/finish?${qs}`, { method: 'POST', signal })).json();
	}
};
	/** Raw body with progress. XHR, because fetch cannot report upload progress. */
	function send(method: string, path: string, body: Blob, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<any> {
		return new Promise((resolve, reject) => {
			let headers: Record<string, string>;
			try { headers = auth(); } catch (e) { reject(e); return; }
			const xhr = new XMLHttpRequest();
			xhr.open(method, base() + path);
			for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
			xhr.setRequestHeader('Content-Type', 'application/octet-stream');
			xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) onProgress(ev.loaded / ev.total); };
			xhr.onerror = () => reject(new OfflineError());
			xhr.onabort = () => reject(new DOMException('aborted', 'AbortError'));
			xhr.onload = () => {
				if (xhr.status === 401) return reject(new AuthError());
				if (xhr.status < 200 || xhr.status >= 300) {
					let detail: string | undefined;
					try { detail = JSON.parse(xhr.responseText)?.detail; } catch { /* not json */ }
					return reject(new ApiError(xhr.status, typeof detail === 'string' ? detail : undefined));
				}
				try { resolve(JSON.parse(xhr.responseText)); } catch { reject(new ApiError(xhr.status, 'unreadable reply')); }
			};
			signal?.addEventListener('abort', () => xhr.abort());
			xhr.send(body);
		});
	}
	return containerApi;
}

/** The photos client (the original, and the default). */
export const containerApi = makeContainerApi(PHOTOS);
