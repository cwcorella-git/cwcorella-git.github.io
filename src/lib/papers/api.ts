// Client for library-api /papers. Same base URL, token and errors as the photo container.
import { env } from '$env/dynamic/public';
import { adminState } from '$lib/admin/state.svelte';
import { ApiError, AuthError, OfflineError } from '$lib/library/api';
import type { Paper } from './logic';

const base = () => (env.PUBLIC_LIBRARY_API_URL || 'https://library-api.cwcorella.com').replace(/\/$/, '');

async function call(path: string, init: RequestInit = {}): Promise<Response> {
	const t = adminState.libraryToken;
	if (!t) throw new AuthError('No library token set. Add it in admin settings.');
	let res: Response;
	try {
		res = await fetch(base() + path, {
			...init,
			headers: { Authorization: 'Bearer ' + t, ...(init.headers as Record<string, string>) },
			credentials: 'omit',
			cache: 'no-store'
		});
	} catch {
		throw new OfflineError();
	}
	if (res.status === 401) throw new AuthError();
	if (!res.ok) {
		let detail: string | undefined;
		try { detail = (await res.json())?.detail; } catch { /* not json */ }
		throw new ApiError(res.status, typeof detail === 'string' ? detail : undefined);
	}
	return res;
}

export function describePapersError(e: unknown): string {
	if (e instanceof AuthError) return e.message === 'Authentication failed.' ? 'The library token was refused. Update it in admin settings.' : e.message;
	if (e instanceof OfflineError) return 'Cannot reach the papers container (the library service may be down).';
	if (e instanceof ApiError) {
		if (e.status === 404 && !e.detail?.startsWith('no such')) return 'The library service has not been updated with the papers container yet.';
		return e.detail ? `Papers: ${e.detail}` : `Papers error ${e.status}.`;
	}
	return e instanceof Error ? e.message : 'Papers failed.';
}

export const papersApi = {
	async list(): Promise<Paper[]> {
		return (await (await call('/papers')).json()).papers;
	},
	async upload(file: File, category: string): Promise<{ paper: Paper; duplicate: boolean }> {
		const q = new URLSearchParams({ name: file.name, category, mtime: String(file.lastModified) });
		return (await call(`/papers?${q}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file })).json();
	},
	async edit(id: string, body: { name?: string; category?: string; tags?: string[]; deleted?: boolean }): Promise<Paper> {
		return (await call(`/papers/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
	},
	async file(id: string, kind: 'view' | 'original'): Promise<Blob> {
		return (await call(`/papers/${id}/${kind}`)).blob();
	}
};
