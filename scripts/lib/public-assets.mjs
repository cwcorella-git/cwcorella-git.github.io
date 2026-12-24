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
	['how far it was checked', /\b(untested|unverified|not independently (?:verified|checked|tested)|research report|not (?:yet )?(?:been )?(?:tested|inspected|verified|checked|installed|reviewed)|listing[- ]only)\b/i],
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

// Placeholders in the rights, support and detail fields say nothing about the product.
const PLACEHOLDER = /^(unknown|unclear|not |see |verify|check |confirm|review )|\b(verify|check|review|confirm)\b.*\b(terms?|rights|permissions|listing)\b|independent validation|\b(not (fully |currently )?|no [^.;]*)(captured|shown|established|displayed|recorded)\b/i;
const MORE = ['gameEmbedding', 'sourceRedistribution', 'modRedistribution', 'modDistribution', 'supportPeriod', 'supportTerm',
	'published', 'updateCadence', 'version', 'sales', 'rig', 'topology', 'formats',
	'godot', 'engineSupport', 'lastActivity', 'scope', 'renderEngine'];
// Family notes mix facts with test suggestions, so they are filtered sentence by sentence.
const SUGGESTION = /^(compare|test|verify|confirm|inspect|check|separately|on one|for [^,]+, (compare|test))\b|\b(compare (it|them)|should be (tested|compared|checked)|needs? (review|testing|verification)|verify)\b/i;

const safeUrl = (u) => (typeof u === 'string' && !leakReason({ url: u }) ? u : null);

/**
 * @param {object[]} records  assets.json `assets`
 * @param {object[]} groups   tool-map.json `groups`
 * @param {{ allow?: Set<string>, shots?: Set<string>, thumbs?: Set<string> }} opts  allow: "id:field"; shots: ids with a screenshot; thumbs: ids with a small copy of the picture
 */
export function selectAssets(records, groups, { allow = new Set(), shots = new Set(), thumbs = new Set() } = {}) {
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

	/** The publishable sentences of a longer note, or null. */
	const prose = (id, field, value) => {
		const keep = String(value ?? '').split(/(?<=[.!?])\s+(?=[A-Z0-9“"])/).filter((s) => {
			if (!s.trim()) return false;
			const why = SUGGESTION.test(s) ? 'test suggestion' : wordingReason(s);
			if (why && !allow.has(`${id}:${field}`)) withheld.push({ id, field, why, text: s });
			return !why || allow.has(`${id}:${field}`);
		});
		return keep.length ? keep.join(' ') : null;
	};

	const families = groups
		.map((g) => {
			const f = { id: g.id, title: text(g.id, 'title', g.title) };
			const blender = prose(g.id, 'blender', g.blender);
			const notes = prose(g.id, 'marketplace', g.marketplace);
			const sources = [...new Set((g.sources ?? []).map((e) => safeUrl(typeof e === 'string' ? e : (e?.url ?? e?.source))).filter(Boolean))];
			if (blender) f.blender = blender;
			if (notes) f.notes = notes;
			if (sources.length) f.sources = sources;
			return f;
		})
		.filter((f) => f.id && f.title);
	const familyIds = new Set(families.map((f) => f.id));

	for (const r of records) {
		const { id } = r;
		if (r.unlisted) continue; // operator: decompilers and decomps are our own reference
		const url = safeUrl(r.url);
		index.push({
			id,
			url,
			name: r.name,
			type: r.type,
			store: r.marketplace && r.marketplace !== 'None' ? r.marketplace : null,
			summary: text(id, 'summary', r.summary),
			tags: list(id, 'tags', r.tags),
			creator: text(id, 'creator', r.creator),
			features: list(id, 'features', r.features),
			cost: costModel(r),
			licenseStatus: r.licenseStatus ?? null,
			rating: r.rating === null || r.rating === undefined || r.rating === '' ? null : Number(r.rating),
			image: shots.has(id) ? `/resources/shots/${id}.webp` : safeUrl(r.image),
			thumb: thumbs.has(id) && !shots.has(id) ? `/resources/thumbs/${id}.webp` : null,
			families: (r.overlapGroups ?? []).filter((f) => familyIds.has(f))
		});
		const d = {
			url,
			creator: index[index.length - 1].creator,
			creatorUrl: safeUrl(r.creatorUrl),
			description: prose(id, 'description', r.description),
			features: index[index.length - 1].features,
			evidence: [...new Set((r.evidence ?? []).map((e) => safeUrl(e?.source)).filter(Boolean))]
		};
		for (const k of ['price', 'license', 'commercialUse', 'blender', 'engine', 'ratingCount', 'lastUpdate', 'captured', 'addedValue', 'nativeAlternative']) {
			d[k] = text(id, k, r[k]);
		}
		for (const k of MORE) {
			const v = Array.isArray(r[k]) ? r[k].join(', ') : r[k];
			d[k] = PLACEHOLDER.test(String(v ?? '').trim()) ? null : text(id, k, v);
		}
		d.legacyFamily = text(id, 'legacyFamily', r.overlapGroup);
		detail[id] = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length)));
	}

	index.sort((a, b) => a.name.localeCompare(b.name));
	return { index: { families, items: index }, detail, withheld };
}

/** The operator's side of the catalogue. Only ever written sealed. */
export function selectPrivate(records, groups, picks = {}, rules = {}, withheld = []) {
	const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));
	// what the wording gate kept off the public page comes back whole for the operator
	const cut = new Map();
	for (const w of withheld) (cut.get(w.id) ?? cut.set(w.id, new Set()).get(w.id)).add(w.field);
	const full = (source, id, names = {}) => Object.fromEntries([...(cut.get(id) ?? [])].map((f) => [names[f] ?? f,
		Array.isArray(source[f]) && f !== 'features' && f !== 'tags' ? source[f].join(', ') : source[f]]));
	const items = {};
	for (const r of records) {
		const p = clean({
			projects: r.projects,
			state: r.status,
			priority: r.priority === 'None' ? null : r.priority,
			notes: r.notes,
			review: typeof r.review === 'string' ? r.review : null,
			tested: r.featuresTested ? 'yes' : null,
			full: cut.has(r.id) ? full(r, r.id) : null,
			// what was read where; seller and buyer claims, so only the source links are public
			evidence: (r.evidence ?? []).filter((e) => e?.text).map((e) => clean({ kind: e.kind, text: e.text, source: safeUrl(e.source) }))
		});
		if (Object.keys(p).length) items[r.id] = p;
	}
	// who may be picked for a job: as the desktop app decided it
	const canon = (u) => String(u ?? '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
	const families = groups.map((g) => {
		const urls = new Set((g.products ?? []).map((p) => canon(p.url)).filter(Boolean));
		const rule = rules[g.family] ?? {};
		const candidates = records.filter((r) => r.overlapGroups?.includes(g.id) || urls.has(canon(r.url))
			|| rule.groups?.includes(r.overlapGroup) || rule.types?.includes(r.type)).map((r) => r.id);
		const whole = full(g, g.id, { marketplace: 'notes' });
		return clean({ id: g.id, title: g.title, plan: g.decision, pick: picks[g.id], candidates,
			full: Object.keys(whole).length ? whole : null });
	});
	return { items, families };
}
