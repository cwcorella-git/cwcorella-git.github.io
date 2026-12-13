// Pure logic for the game-assets tab of /resources. Data: static/resources/assets-*.json.

export interface AssetRow {
	id: string; name: string; type: string; store: string | null; summary: string | null; tags: string[];
	cost: string; licenseStatus: string | null; rating: number | null; image: string | null; families: string[];
}
export interface AssetDetail {
	url?: string; creator?: string; features?: string[]; evidence?: string[]; price?: string; license?: string;
	commercialUse?: string; blender?: string; engine?: string; ratingCount?: string; lastUpdate?: string;
	captured?: string; addedValue?: string; nativeAlternative?: string;
}
export interface Family { id: string; title: string }
export interface AssetIndex { families: Family[]; items: AssetRow[] }

export const LICENSE_LABELS: Record<string, string> = {
	listed: 'License listed', unclear: 'License unclear', 'encrypted-unclear': 'Encrypted / unclear'
};
export const licenseLabel = (s: string | null) => LICENSE_LABELS[s ?? ''] ?? 'Unknown';

export interface AssetFilter { query: string; type: string; store: string; cost: string; license: string }
export const NO_FILTER: AssetFilter = { query: '', type: '', store: '', cost: '', license: '' };

export function matchesAsset(a: AssetRow, f: AssetFilter): boolean {
	if (f.type && a.type !== f.type) return false;
	if (f.store && a.store !== f.store) return false;
	if (f.cost && a.cost !== f.cost) return false;
	if (f.license && licenseLabel(a.licenseStatus) !== f.license) return false;
	const words = f.query.toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return true;
	const hay = [a.name, a.type, a.store, a.summary, ...a.tags].join(' ').toLowerCase();
	return words.every((w) => hay.includes(w));
}

export function sortAssets(items: AssetRow[], sort: 'name' | 'rating'): AssetRow[] {
	const byName = (a: AssetRow, b: AssetRow) => a.name.localeCompare(b.name);
	return [...items].sort(sort === 'name' ? byName : (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || byName(a, b));
}

/** Distinct values with counts, most common first. */
export function facet(items: AssetRow[], pick: (a: AssetRow) => string | null): [string, number][] {
	const n = new Map<string, number>();
	for (const a of items) {
		const v = pick(a);
		if (v) n.set(v, (n.get(v) ?? 0) + 1);
	}
	return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ── the URL is the tab's state: /resources?tab=assets&view=…&asset=…&compare=a,b ──
export const MAX_COMPARE = 4;
export interface AssetsUrl { tab: 'links' | 'assets'; view: 'list' | 'families' | 'compare'; asset: string | null; compare: string[] }

export function parseUrl(params: URLSearchParams): AssetsUrl {
	const view = params.get('view');
	return {
		tab: params.get('tab') === 'assets' ? 'assets' : 'links',
		view: view === 'families' || view === 'compare' ? view : 'list',
		asset: params.get('asset'),
		compare: [...new Set((params.get('compare') ?? '').split(',').filter(Boolean))].slice(0, MAX_COMPARE)
	};
}

export function assetsHref(state: AssetsUrl, change: Partial<AssetsUrl> = {}): string {
	const s = { ...state, ...change };
	if (s.tab === 'links') return '/resources';
	const p = new URLSearchParams({ tab: 'assets' });
	if (s.view !== 'list') p.set('view', s.view);
	if (s.asset) p.set('asset', s.asset);
	if (s.compare.length) p.set('compare', s.compare.join(','));
	return `/resources?${p.toString().replace(/%2C/g, ',')}`;
}

export function toggleCompare(ids: string[], id: string): string[] {
	if (ids.includes(id)) return ids.filter((x) => x !== id);
	return ids.length >= MAX_COMPARE ? ids : [...ids, id];
}
