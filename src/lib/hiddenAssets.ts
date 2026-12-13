// Records the operator has ruled out: static/resources/hidden.json, a plain list of ids.
import { commitFiles, getRawFile } from '$lib/admin/github';

const PATH = 'static/resources/hidden.json';

export const withHidden = (ids: string[], id: string, hide: boolean) =>
	hide ? [...new Set([...ids, id])].sort() : ids.filter((x) => x !== id);

/** The list as visitors get it, or, with a token, as the repo has it now (the deploy lags). */
export async function loadHidden(pat: string | null): Promise<string[]> {
	if (pat) return JSON.parse((await getRawFile(pat, PATH)) ?? '[]');
	const res = await fetch('/resources/hidden.json', { cache: 'no-cache' });
	return res.ok ? res.json() : [];
}

// one write at a time, or a second tap would be built on the list the first is replacing
let queue: Promise<unknown> = Promise.resolve();

export function saveHidden(pat: string, id: string, hide: boolean): Promise<string[]> {
	const run = queue.then(async () => {
		const next = withHidden(await loadHidden(pat), id, hide);
		await commitFiles(pat, [{ path: PATH, content: JSON.stringify(next) }], `resources: ${hide ? 'hide' : 'restore'} an asset`);
		return next;
	});
	queue = run.catch(() => {});
	return run;
}
