import type { PrivateAsset } from './privateAssets';
// Pure logic for the game-assets tab of /resources. Data: static/resources/assets-*.json.

export interface AssetRow {
	id: string; name: string; type: string; store: string | null; summary: string | null; tags: string[];
	cost: string; licenseStatus: string | null; rating: number | null; image: string | null; thumb?: string | null; families: string[]; creator: string | null; url?: string | null; features?: string[];
}
export interface AssetDetail {
	url?: string; creator?: string; features?: string[]; evidence?: string[]; price?: string; license?: string;
	commercialUse?: string; blender?: string; engine?: string; ratingCount?: string; lastUpdate?: string;
	captured?: string; addedValue?: string; nativeAlternative?: string;
	gameEmbedding?: string; sourceRedistribution?: string; modRedistribution?: string; modDistribution?: string;
	supportPeriod?: string; supportTerm?: string; published?: string; updateCadence?: string; version?: string;
	sales?: string; rig?: string; topology?: string; formats?: string;
	godot?: string; engineSupport?: string; lastActivity?: string; scope?: string; renderEngine?: string; legacyFamily?: string;
	description?: string; creatorUrl?: string;
}
export interface Family { id: string; title: string; blender?: string; notes?: string; sources?: string[] }
export interface AssetIndex { families: Family[]; items: AssetRow[] }

export const LICENSE_LABELS: Record<string, string> = {
	listed: 'License listed', unclear: 'License unclear', 'encrypted-unclear': 'Encrypted / unclear'
};
export const licenseLabel = (s: string | null) => LICENSE_LABELS[s ?? ''] ?? 'Unknown';

export const LICENSE_HINTS: Record<string, string> = {
	listed: 'The listing shows a licence label. Read the exact terms for your tier before shipping.',
	unclear: 'No reliable licence text was found. Check the listing and the seller’s terms.',
	'encrypted-unclear': 'Store packages are often encrypted or DRM-bound. Listed for reference only.'
};
export const baselineHeading = (familyId: string) => (familyId.startsWith('family-godot-') ? 'already in Godot' : 'already in Blender');

// The catalogue has hundreds of types, most used once. First match wins.
const GROUPS: [string, RegExp][] = [
	['Demos & learning', /\bdemo\b|learning|training|starter|tutorial/],
	['AI tools', /\bai\b|\bai-|agent|\bmcp\b|image-to-3d|research code/],
	['Animation', /animat|mocap|retarget|lip-sync|crowd|motion|posing|inverse-kinematics|creature simulation|mixamo/],
	['Characters, rigging & cloth', /character|\brig|skin|weight|anatomy|hair|\bfur\b|cloth|garment|clothing|wearable|facial|bone|shape key|creature|honey select/],
	['VFX & simulation', /\bvfx\b|fluid|liquid|simulat|destruction|fracture|volumetric|\bvdb\b|water|weather|snow|\bfog\b|fire|particle|effect|droplet|rope|cable|flock|physics/],
	['Environment & props', /prop\b|props|environment|vegetation|terrain|rock|architect|building|foliage|scatter|plant|tree|flower|grass|river|road|interior|furnish|kitbash|warehouse|modular|asset pack|biome/],
	['Materials & textures', /material|textur|bak|paint|decal|pbr|alpha|brush|normal map|surfac/],
	['Shaders, lighting & rendering', /shader|render|light|compositor|compositing|post-processing|sky|cloud|atmosphere|camera|npr|line-art|hdri|noise/],
	['Modeling & sculpting', /model|mesh|\buv\b|uv-|retopo|topology|sculpt|hard-surface|curve|geometry|bas-relief|quad|cad|slicing|photogrammetry|outliner/],
	['Pipeline & files', /import|export|bridge|pipeline|interchange|asset (browser|library)|asset site|library|optimi|batch|backup|queue/],
	['Engine & game code', /engine|godot|unity|game|audio|debug|profiler|framework|multiplayer|gdscript|steam|console|runtime|houdini|editor/],
	['Code repositories', /repository/],
	['Other Blender add-ons', /blender|add-on|addon/]
];
export function typeGroup(type: string): string {
	const t = type.toLowerCase();
	return GROUPS.find(([, re]) => re.test(t))?.[0] ?? 'Everything else';
}

export interface AssetFilter { query: string; type: string; store: string; cost: string; license: string; family: string }
export const NO_FILTER: AssetFilter = { query: '', type: '', store: '', cost: '', license: '', family: '' };

/** `also`: more text to search, such as the private project names. */
export function matchesAsset(a: AssetRow, f: AssetFilter, also: string[] = []): boolean {
	if (f.type && typeGroup(a.type) !== f.type) return false;
	if (f.store && a.store !== f.store) return false;
	if (f.cost && a.cost !== f.cost) return false;
	if (f.family && !a.families.includes(f.family)) return false;
	if (f.license && licenseLabel(a.licenseStatus) !== f.license) return false;
	const words = f.query.toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return true;
	const hay = [a.name, a.type, a.store, a.creator, a.summary, ...a.tags, ...(a.features ?? []), ...also].join(' ').toLowerCase();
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

export const PRIVATE_FIELDS: [keyof PrivateAsset, string][] = [
	['projects', 'project fit'], ['state', 'state'], ['priority', 'priority'], ['tested', 'features tested'],
	['review', 'your review'], ['notes', 'notes']
];
export const STATE_LABELS: Record<string, string> = { review: 'Needs review', shortlist: 'Shortlisted', exclude: 'Excluded' };
export function privateText(p: PrivateAsset | undefined, key: keyof PrivateAsset): string {
	const v = p?.[key];
	if (Array.isArray(v)) return v.join(', ');
	return key === 'state' ? (STATE_LABELS[String(v)] ?? String(v ?? '')) : String(v ?? '');
}

/** Priority order as the desktop app had it: whole numbers first, everything else last, then name. */
export function sortByPriority<T extends AssetRow>(items: T[], priv: Record<string, PrivateAsset>): T[] {
	const rank = (a: T) => { const p = priv[a.id]?.priority; return Number.isInteger(p) ? (p as number) : 99; };
	return [...items].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

// ── the URL is the tab's state: /resources?tab=assets&view=…&asset=…&compare=a,b ──
export const MAX_COMPARE = 4;
export interface AssetsUrl { tab: 'links' | 'assets'; view: 'list' | 'families' | 'compare' | 'hidden' | 'plan'; asset: string | null; compare: string[] }

export function parseUrl(params: URLSearchParams): AssetsUrl {
	const view = params.get('view');
	return {
		tab: params.get('tab') === 'assets' ? 'assets' : 'links',
		view: view === 'families' || view === 'compare' || view === 'hidden' || view === 'plan' ? view : 'list',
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

export const FIELDS: [keyof AssetDetail, string][] = [
	['creator', 'by'], ['price', 'price'], ['license', 'license'], ['commercialUse', 'commercial use'],
	['gameEmbedding', 'ship in a game'], ['modRedistribution', 'include in mods'], ['sourceRedistribution', 'share source files'],
	['modDistribution', 'licence notes'], ['blender', 'Blender'], ['engine', 'engine'], ['version', 'version'],
	['formats', 'formats'], ['rig', 'rig'], ['topology', 'topology'], ['ratingCount', 'ratings'], ['sales', 'sales'],
	['published', 'published'], ['lastUpdate', 'last update'], ['updateCadence', 'update cadence'],
	['supportTerm', 'support'], ['supportPeriod', 'support period'], ['addedValue', 'added value'],
	['nativeAlternative', 'built-in alternative'], ['godot', 'Godot version'], ['engineSupport', 'engine support'],
	['renderEngine', 'renderer'], ['scope', 'scope'], ['lastActivity', 'last activity'], ['description', 'description'], ['legacyFamily', 'older family label'], ['captured', 'listing read on']
];

/** The comparison as a table: a header row of names, then one row per field any of them has. */
export function compareTable(items: AssetRow[], details: Record<string, AssetDetail>, priv: Record<string, PrivateAsset> = {}, families: Family[] = []): string[][] {
	const rows: [string, (a: AssetRow) => unknown][] = [
		['type', (a) => a.type], ['store', (a) => a.store], ['cost', (a) => a.cost],
		['licence status', (a) => licenseLabel(a.licenseStatus)], ['rating', (a) => a.rating],
		['summary', (a) => a.summary], ['tags', (a) => a.tags.join(', ')], ['link', (a) => details[a.id]?.url],
		['capability families', (a) => families.filter((f) => a.families.includes(f.id)).map((f) => f.title).join(', ')],
		['features', (a) => details[a.id]?.features?.join('; ')],
		...FIELDS.map(([k, label]): [string, (a: AssetRow) => unknown] => [label, (a) => details[a.id]?.[k]]),
		...PRIVATE_FIELDS.map(([k, label]): [string, (a: AssetRow) => unknown] => [label, (a) => privateText(priv[a.id], k)])
	];
	const body = rows.map(([label, pick]) => [label, ...items.map((a) => String(pick(a) ?? ''))]);
	return [['', ...items.map((a) => a.name)], ...body.filter((r) => r.slice(1).some(Boolean))];
}

export const toMarkdown = (t: string[][]) => {
	const line = (r: string[]) => `| ${r.map((c) => c.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')).join(' | ')} |`;
	return [line(t[0]), line(t[0].map(() => '---')), ...t.slice(1).map(line)].join('\n') + '\n';
};

// a leading = + - @ is run as a formula by spreadsheets
export const toCsv = (t: string[][]) =>
	t.map((r) => r.map((c) => `"${(/^[=+\-@]/.test(c) ? `'${c}` : c).replace(/"/g, '""')}"`).join(',')).join('\r\n') + '\r\n';
