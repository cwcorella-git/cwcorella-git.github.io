/**
 * Journals shared with Veritable Games, read-only, via library-api (`/journals`).
 * Design: docs/superpowers/specs/2026-12-12-shared-journals.md
 */

export interface SharedMeta {
	id: number;
	title: string;
	category_id: string | null;
	created_at: string;
	updated_at: string;
}
export interface SharedDoc extends SharedMeta { content: string | null; }
export interface SharedList { items: SharedMeta[]; categories: { id: string; name: string }[]; }

/** sha256 of the words alone, so formatting differences don't count. '' if no words.
 *  Mirrors library-api backend/api/journals.py `fingerprint`. */
export async function fingerprint(text: string): Promise<string> {
	const words = text
		.replace(/^(content-type|wiki-format|creation-date):.*$/gim, ' ')
		.replace(/^\s*#{1,6}[ \t].*$/m, (line, at, all) => (all.slice(0, at).trim() ? line : ' '))
		.replace(/<[^>\n]*>/g, ' ')
		.replace(/&[a-z#0-9]+;/gi, ' ')
		.toLowerCase()
		.match(/[\p{L}\p{N}]+/gu);
	if (!words) return '';
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(words.join(' ')));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class SharedError extends Error {
	constructor(message: string, public status: number) { super(message); }
}

export async function sharedGet<T>(path: string, token: string, base: string, f: typeof fetch = fetch): Promise<T> {
	let res: Response;
	try {
		res = await f(base + path, { headers: { Authorization: `Bearer ${token}` } });
	} catch {
		throw new SharedError('the workstation is unreachable', 0);
	}
	if (!res.ok) {
		throw new SharedError(
			res.status === 401 ? 'the library token was refused'
				: res.status === 404 || res.status === 503 ? 'not switched on at the workstation yet'
				: `the workstation answered ${res.status}`,
			res.status
		);
	}
	return res.json() as Promise<T>;
}

const CACHE = 'cwc-journal-fp';

/**
 * Which old journals say exactly what a VG journal says. Decrypting is slow with
 * a passphrase key, so each result is remembered against the file's IV: an edit
 * writes a new IV and is compared again. An entry that cannot be read is never
 * reported, so it stays visible.
 */
export async function findSuperseded(
	slugs: string[],
	vg: Set<string>,
	read: (slug: string) => Promise<{ iv: string; text: () => Promise<string> }>,
	store: Pick<Storage, 'getItem' | 'setItem'>,
	progress: (done: number) => void = () => {}
): Promise<Set<string>> {
	let cache: Record<string, string> = {};
	try { cache = JSON.parse(store.getItem(CACHE) ?? '{}'); } catch { /* rebuild */ }
	const out = new Set<string>();
	let done = 0;
	for (const slug of slugs) {
		try {
			const file = await read(slug);
			const key = `${slug} ${file.iv}`;
			cache[key] ??= await fingerprint(await file.text());
			if (cache[key] && vg.has(cache[key])) out.add(slug);
		} catch { /* unreadable: leave it in the list */ }
		progress(++done);
		if (done % 20 === 0 || done === slugs.length) store.setItem(CACHE, JSON.stringify(cache));
	}
	return out;
}
