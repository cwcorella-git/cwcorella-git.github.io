// Pure logic for the public game-assets export. No I/O, so it is testable.
// Source: ~/Projects/apps/asset-index (workstation). Only the fields built here leave it.
// Never exported: projects, status, priority, notes, review, featuresTested, evidence
// text, family test plans, and anything a later edit adds to the catalogue.

import { leakReason } from './public-links.mjs';

// Catalogue prose sometimes carries the operator's own judgement or says where a
// copy is kept. A string that matches is withheld and reported, never rewritten.
const WORDING = [
	['project name', /\b(noxii|autumn|cosmic[ -]knights|dodec|on[ -]command)\b/i],
	['verdict', /\b(shortlist\w*|exclu(?:de[ds]?|sion)|candidates?|fit|fits|realism|art direction|mismatch|before purchase)\b/i],
	['comparison note', /\b(compare (?:it |its |this )?(?:with|against|on|to)|compare its|outside[- ]list|comparison alternative|retained as|age alone)\b/i],
	['first person', /\b(our|we|us)\b/i],
	['how far it was checked', /\b(untested|unverified|not (?:yet )?(?:been )?(?:tested|inspected|verified|checked|installed|reviewed)|listing[- ]only)\b/i],
	['local copy', /(\/data\/|\/home\/|\bworkstation\b|\blocal (?:library|copy|demo)|\bgodot-demos\b|\bsaved-links\b|\bheld locally\b)/i]
];

export function wordingReason(text) {
	const hit = WORDING.find(([, re]) => re.test(text));
	return hit ? hit[0] : null;
}

/** Same grouping as asset-index desktop/labels.py cost_model. */
export function costModel(record) {
	const models = ['Free', 'Paid', 'Free and paid options', 'Pay what you want', 'Unknown'];
	if (models.includes(record.costModel)) return record.costModel;
	const price = String(record.price ?? '').trim().toLowerCase();
	if (!price || /not (?:visible|captured|recorded|listed|shown|exposed)|unknown|verify (?:the )?(?:current )?price|price (?:is )?unclear/.test(price)) return 'Unknown';
	if (/pay[- ]what[- ]you[- ]want|suggested minimum|\w+ minimum|[€$£]0\+/.test(price)) return 'Pay what you want';
	const free = /\bfree\b|[€$£]\s*0(?:\.00)?\b/.test(price);
	const paid = /[€$£]\s*\d|\d+(?:\.\d+)?\s*(?:usd|eur|gbp)\b|\bpaid\b/.test(price) || /^\d+(?:\.\d+)?$/.test(price);
	if (free && paid) return 'Free and paid options';
	return free ? 'Free' : paid ? 'Paid' : 'Unknown';
}

const safeUrl = (u) => (typeof u === 'string' && !leakReason({ url: u }) ? u : null);

/**
 * @param {object[]} records  assets.json `assets`
 * @param {object[]} groups   tool-map.json `groups`
 * @param {{ allow?: Set<string>, shots?: Set<string> }} opts  allow: "id:field"; shots: ids with a screenshot
 */
export function selectAssets(records, groups, { allow = new Set(), shots = new Set() } = {}) {
	const withheld = [];
	const index = [];
	const detail = {};

	/** A string if it may be published, else null (and reported). */
	const text = (id, field, value) => {
		if (value === null || value === undefined) return null;
		const s = String(value).trim();
		if (!s || /^(unknown\b|not (shown|captured|visible|recorded|listed|exposed)[^;,]{0,30}$)/i.test(s)) return null;
		const why = wordingReason(s);
		if (why && !allow.has(`${id}:${field}`)) {
			withheld.push({ id, field, why, text: s });
			return null;
		}
		return s;
	};
	const list = (id, field, values) => (Array.isArray(values) ? values.map((v) => text(id, field, v)).filter(Boolean) : []);

	const families = groups.map((g) => ({ id: g.id, title: text(g.id, 'title', g.title) })).filter((f) => f.id && f.title);
	const familyIds = new Set(families.map((f) => f.id));

	for (const r of records) {
		const { id } = r;
		const url = safeUrl(r.url);
		index.push({
			id,
			name: r.name,
			type: r.type,
			store: r.marketplace && r.marketplace !== 'None' ? r.marketplace : null,
			summary: text(id, 'summary', r.summary),
			tags: list(id, 'tags', r.tags),
			cost: costModel(r),
			licenseStatus: r.licenseStatus ?? null,
			rating: r.rating === null || r.rating === undefined || r.rating === '' ? null : Number(r.rating),
			image: shots.has(id) ? `/resources/shots/${id}.webp` : safeUrl(r.image),
			families: (r.overlapGroups ?? []).filter((f) => familyIds.has(f))
		});
		const d = {
			url,
			creator: text(id, 'creator', r.creator),
			features: list(id, 'features', r.features),
			evidence: [...new Set((r.evidence ?? []).map((e) => safeUrl(e?.source)).filter(Boolean))]
		};
		for (const k of ['price', 'license', 'commercialUse', 'blender', 'engine', 'ratingCount', 'lastUpdate', 'captured', 'addedValue', 'nativeAlternative']) {
			d[k] = text(id, k, r[k]);
		}
		detail[id] = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length)));
	}

	index.sort((a, b) => a.name.localeCompare(b.name));
	return { index: { families, items: index }, detail, withheld };
}
