// What the operator changes on the game-assets tab: a layer over the sealed catalogue export,
// kept encrypted under the content key. The catalogue itself is never written from here.
import type { EncryptedDoc } from '$lib/admin/crypto';
import { commitFiles, getRawFile } from '$lib/admin/github';
import type { PrivateData } from '$lib/privateAssets';
import { inTurn } from '$lib/writeInTurn';
import { STATE_LABELS } from '$lib/assetsLogic';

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
	| { resetPlan: true }
	| { merge: Edits };

export function applyPatch(edits: Edits, patch: Patch): Edits {
	if ('resetPlan' in patch) return { records: edits.records, plan: {} };
	if ('merge' in patch) {
		const join = <T extends object>(a: Record<string, T>, b: Record<string, T>) =>
			({ ...a, ...Object.fromEntries(Object.entries(b).map(([id, e]) => [id, { ...a[id], ...e }])) });
		return { records: join(edits.records, patch.merge.records), plan: join(edits.plan, patch.merge.plan) };
	}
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
		return { ...f, pick: e.pick === undefined ? f.pick : (e.pick ?? undefined), mine: e.pick !== undefined, edited: true, accepted: e.accepted };
	});
	return { items, families };
}

/**
 * The desktop app's user-state.json as web edits. Only what the site can show is taken: unknown records,
 * unknown jobs and unknown states are counted in `skipped` and left out.
 */
export function fromAppState(raw: unknown, known: { records: Set<string>; families: Set<string> }): { edits: Edits; skipped: number } {
	const edits = noEdits();
	let skipped = 0;
	const o = (raw && typeof raw === 'object' ? raw : {}) as { records?: Record<string, unknown>; selections?: Record<string, unknown> };
	for (const [id, v] of Object.entries(o.records ?? {})) {
		const e = (v && typeof v === 'object' ? v : {}) as { status?: unknown; review?: unknown };
		const entry: Record<string, string> = {};
		if (typeof e.status === 'string' && e.status in STATE_LABELS) entry.state = e.status;
		if (typeof e.review === 'string') entry.review = e.review;
		if (!known.records.has(id) || !Object.keys(entry).length) { skipped++; continue; }
		edits.records[id] = entry;
	}
	for (const [family, v] of Object.entries(o.selections ?? {})) {
		const s = (v && typeof v === 'object' ? v : {}) as { record?: unknown; source?: unknown; accepted?: unknown };
		if (!known.families.has(family)) { skipped++; continue; }
		const entry: { pick?: string | null; accepted?: boolean } = {};
		if (s.source !== 'catalog') entry.pick = typeof s.record === 'string' && s.record.trim() ? s.record : null;
		if (s.accepted === true) entry.accepted = true;
		if (entry.pick && !known.records.has(entry.pick)) { skipped++; continue; }
		if (Object.keys(entry).length) edits.plan[family] = entry;
	}
	return { edits, skipped };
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

export function saveEdit(pat: string, patch: Patch, decrypt: (d: EncryptedDoc) => Promise<string>,
	encrypt: (s: string) => Promise<EncryptedDoc>): Promise<void> {
	return inTurn(async () => {
		const next = applyPatch(await loadEdits(pat, decrypt), patch);
		const content = JSON.stringify(await encrypt(JSON.stringify(next)));
		await commitFiles(pat, [{ path: EDITS_PATH, content }], 'resources: asset review or plan edit');
	});
}
