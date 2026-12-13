import { compareTable, toMarkdown, toCsv , typeGroup, baselineHeading } from './assetsLogic';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { matchesAsset, sortAssets, facet, parseUrl, assetsHref, toggleCompare, NO_FILTER, type AssetRow } from './assetsLogic';

const a = (o: Partial<AssetRow>): AssetRow => ({ id: 'a', name: 'Alpha', type: 'Shader', store: 'Fab', summary: 'water surface',
	tags: ['ocean'], cost: 'Paid', licenseStatus: 'listed', rating: null, image: null, families: [], creator: null, ...o });

describe('filtering', () => {
	it('needs every word, across name, summary and tags', () => {
		expect(matchesAsset(a({}), { ...NO_FILTER, query: 'OCEAN water' })).toBe(true);
		expect(matchesAsset(a({}), { ...NO_FILTER, query: 'water lava' })).toBe(false);
	});
	it('each select narrows', () => {
		for (const f of [{ type: 'x' }, { store: 'x' }, { cost: 'Free' }, { license: 'Unknown' }])
			expect(matchesAsset(a({}), { ...NO_FILTER, ...f })).toBe(false);
		expect(matchesAsset(a({}), { ...NO_FILTER, license: 'License listed' })).toBe(true);
	});
	it('sorts by rating with unrated last, and counts facets', () => {
		const list = [a({ id: '1', name: 'B' }), a({ id: '2', name: 'C', rating: 5 }), a({ id: '3', name: 'A' })];
		expect(sortAssets(list, 'rating').map((x) => x.id)).toEqual(['2', '3', '1']);
		expect(facet(list, (x) => x.store)).toEqual([['Fab', 3]]);
	});
});

describe('url', () => {
	it('round-trips', () => {
		const s = parseUrl(new URLSearchParams('tab=assets&view=compare&compare=a,b,a,c,d,e&asset=x'));
		expect(s.compare).toEqual(['a', 'b', 'c', 'd']);
		expect(assetsHref(s)).toBe('/resources?tab=assets&view=compare&asset=x&compare=a,b,c,d');
		expect(assetsHref(s, { tab: 'links' })).toBe('/resources');
	});
	it('caps compare at four', () => {
		expect(toggleCompare(['a', 'b', 'c', 'd'], 'e')).toHaveLength(4);
		expect(toggleCompare(['a', 'b'], 'a')).toEqual(['b']);
	});
});

describe('published data', () => {
	const read = (f: string) => readFileSync(new URL(`../../static/resources/${f}`, import.meta.url), 'utf8');
	it('holds no private field or project name in the text', () => {
		const index = JSON.parse(read('assets-index.json'));
		const detail = JSON.parse(read('assets-detail.json'));
		const keys = new Set([...index.items, ...Object.values<object>(detail)].flatMap((r) => Object.keys(r as object)));
		for (const k of ['projects', 'status', 'priority', 'notes', 'review', 'featuresTested', 'private']) expect(keys.has(k)).toBe(false);
		const prose = Object.values<Record<string, unknown>>(detail).flatMap((d) => [d.features, d.addedValue, d.nativeAlternative])
			.concat(index.items.map((i: AssetRow) => i.summary));
		expect(JSON.stringify(prose)).not.toMatch(/noxii|cosmic knights|shortlist/i);
	});
});

describe('compare export', () => {
	const a = { id: 'a', name: 'A|B', type: 'addon', store: null, summary: '=1+1', tags: [], cost: 'Free', licenseStatus: 'listed', rating: null, image: null, families: [] };
	const t = compareTable([a], { a: { version: '1.0' } });
	it('has one row per field with a value', () => {
		expect(t[0]).toEqual(['', 'A|B']);
		expect(t.map((r) => r[0])).toContain('version');
		expect(t.map((r) => r[0])).not.toContain('store');
	});
	it('escapes table pipes and spreadsheet formulas', () => {
		expect(toMarkdown(t)).toContain('A\\|B');
		expect(toCsv(t)).toContain(`"'=1+1"`);
	});
});

describe('type groups', () => {
	it('puts narrow types into a few groups', () => {
		for (const [type, group] of [
			['Retopology & remesh tool', 'Modeling & sculpting'], ['Rigged character base mesh', 'Characters, rigging & cloth'],
			['Official demo project', 'Demos & learning'], ['Engine addon', 'Engine & game code'], ['Bundle', 'Everything else']
		]) expect(typeGroup(type)).toBe(group);
	});
});

describe('families', () => {
	it('filters by family and names the right built-in baseline', () => {
		const x = a({ families: ['family-godot-sky'] });
		expect(matchesAsset(x, { ...NO_FILTER, family: 'family-godot-sky' })).toBe(true);
		expect(matchesAsset(x, { ...NO_FILTER, family: 'other' })).toBe(false);
		expect(baselineHeading('family-godot-sky')).toBe('already in Godot');
		expect(baselineHeading('family-02-uv-workflow')).toBe('already in Blender');
	});
});
