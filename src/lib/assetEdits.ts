// What the operator changes on the game-assets tab: a layer over the sealed catalogue export,
// kept encrypted under the content key. The catalogue itself is never written from here.
import type { EncryptedDoc } from '$lib/admin/crypto';
import { commitFiles, getRawFile } from '$lib/admin/github';
import type { PrivateData } from '$lib/privateAssets';

export const EDITS_PATH = 'static/docs/private/asset-edits.enc';

export interface Edits {
	records: Record<string, { state?: string; review?: string }>;
	/** pick: absent = the catalogue's default, null = no product (built-in tools) */
	plan: Record<string, { pick?: string | null; accepted?: boolean }>;
}
export const noEdits = (): Edits => ({ records: {}, plan: {} });

/** An explicit `undefined` puts the catalogue's value back. */
export type Patch =
	| { record: string; state?: string; review?: string }
	| { family: string; pick?: string | null; accepted?: boolean }
	| { resetPlan: true };

export function applyPatch(edits: Edits, patch: Patch): Edits {
	if ('resetPlan' in patch) return { records: edits.records, plan: {} };
	const [group, id, change] = 'record' in patch
		? (['records', patch.record, omit(patch, 'record')] as const)
		: (['plan', patch.family, omit(patch, 'family')] as const);
	const entry: Record<string, unknown> = { ...edits[group][id], ...change };
	for (const k of Object.keys(entry)) if (entry[k] === undefined) delete entry[k];
	const next: Record<string, unknown> = { ...edits[group] };
	if (Object.keys(entry).length) next[id] = entry;
	else delete next[id];
	return { ...edits, [group]: next };
}
function omit<T extends object>(o: T, key: keyof T) {
	const rest: Partial<T> = { ...o };
	delete rest[key];
	return rest;
}

export function applyEdits(data: PrivateData, edits: Edits): PrivateData {
	const items = { ...data.items };
	for (const [id, e] of Object.entries(edits.records)) items[id] = { ...items[id], ...e };
	const families = data.families.map((f) => {
		const e = edits.plan[f.id];
		if (!e) return f;
		return { ...f, pick: e.pick === undefined ? f.pick : (e.pick ?? undefined), mine: e.pick !== undefined, accepted: e.accepted };
	});
	return { items, families };
}

/** A price is only summed when the listing text names exactly one dollar amount. */
export function simplePrice(text: string): number | null {
	const hits = [...text.matchAll(/\$(\d+(?:\.\d+)?)/g)];
	return hits.length === 1 ? Number(hits[0][1]) : null;
}

export async function loadEdits(pat: string, decrypt: (d: EncryptedDoc) => Promise<string>): Promise<Edits> {
	const raw = await getRawFile(pat, EDITS_PATH);
	return raw ? { ...noEdits(), ...JSON.parse(await decrypt(JSON.parse(raw))) } : noEdits();
}

// one write at a time, each built on what the repo holds then
let queue: Promise<unknown> = Promise.resolve();

export function saveEdit(pat: string, patch: Patch, decrypt: (d: EncryptedDoc) => Promise<string>,
	encrypt: (s: string) => Promise<EncryptedDoc>): Promise<void> {
	const run = queue.then(async () => {
		const next = applyPatch(await loadEdits(pat, decrypt), patch);
		const content = JSON.stringify(await encrypt(JSON.stringify(next)));
		await commitFiles(pat, [{ path: EDITS_PATH, content }], 'resources: asset review or plan edit');
	});
	queue = run.catch(() => {});
	return run;
}
