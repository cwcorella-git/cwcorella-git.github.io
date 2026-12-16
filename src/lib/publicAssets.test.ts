import { generateKeys, importPrivate, importPublic, open, seal } from './journals/capsule';
import { describe, it, expect } from 'vitest';
// @ts-expect-error plain script module, no types
import { selectPrivate, selectAssets, costModel, wordingReason } from '../../scripts/lib/public-assets.mjs';

const record = {
	id: 'a', name: 'Autumn Trees', type: 'Model / prop pack', url: 'https://x.org/a', marketplace: 'Gumroad',
	summary: 'Tree pack.', projects: ['Noxii'], status: 'exclude', priority: 3, notes: 'private note',
	review: 'Listing only.', featuresTested: 'secret-test', overlapGroups: ['f1', 'gone'],
	features: ['120 trees', 'Good fit for Noxii'], price: '$5', private: ['projects'],
	evidence: [{ text: 'evidence words', source: 'https://x.org/e' }, { text: 't', source: 'http://localhost/z' }]
};
const groups = [{ id: 'f1', title: 'Trees', decision: 'compare them', family: 'Trees' }];

describe('selectAssets', () => {
	const out = selectAssets([record], groups);
	const published = JSON.stringify([out.index, out.detail]);

	it('publishes no private field or judgement', () => {
		for (const s of ['Noxii', 'exclude', 'private note', 'Listing only', 'secret-test', 'evidence words', 'compare them', 'priority', 'localhost'])
			expect(published).not.toContain(s);
	});
	it('keeps facts, the name and known families', () => {
		expect(out.index.items[0]).toMatchObject({ name: 'Autumn Trees', cost: 'Paid', families: ['f1'] });
		expect(out.detail.a.features).toEqual(['120 trees']);
		expect(out.detail.a.evidence).toEqual(['https://x.org/e']);
	});
	it('reports what it withheld, and an allow entry lets it through', () => {
		expect(out.withheld.map((w: { field: string }) => w.field)).toEqual(['features']);
		expect(selectAssets([record], groups, { allow: new Set(['a:features']) }).detail.a.features).toHaveLength(2);
	});
	it('prefers a screenshot over the store image', () => {
		const r = { ...record, image: 'https://x.org/i.jpg' };
		expect(selectAssets([r], groups).index.items[0].image).toBe('https://x.org/i.jpg');
		expect(selectAssets([r], groups, { shots: new Set(['a']) }).index.items[0].image).toBe('/resources/shots/a.webp');
	});
});

describe('helpers', () => {
	it('groups cost as the desktop app does', () => {
		for (const [price, want] of [['Free', 'Free'], ['$19.99', 'Paid'], ['Free; $10 pro', 'Free and paid options'], ['$0+', 'Pay what you want'], ['not captured', 'Unknown']])
			expect(costModel({ price })).toBe(want);
	});
	it('does not trip on ordinary words', () => expect(wordingReason('Outfit and profit tools for users')).toBeNull());
});

describe('rights, support and family notes', () => {
	const r = { ...record, rig: 'Not applicable', supportPeriod: 'Not checked in this capture; verify listing.', gameEmbedding: 'Verify package terms before embedding', version: '1.0', formats: ['FBX', 'glTF'] };
	const fam = [{ id: 'f', title: 'Packing', blender: 'Blender packs UV islands.', marketplace: 'Tool A packs faster. Compare it with native packing.', decision: 'Test both on noxii.', sources: [{ name: 'manual', url: 'https://docs.blender.org/x' }] }];
	const out = selectAssets([r], fam);
	it('drops placeholders and keeps real values', () => {
		expect(out.detail.a).toMatchObject({ version: '1.0', formats: 'FBX, glTF' });
		for (const k of ['rig', 'supportPeriod', 'gameEmbedding']) expect(out.detail.a[k]).toBeUndefined();
	});
	it('keeps the factual sentences of a family note and no test plan', () => {
		expect(out.index.families[0]).toEqual({ id: 'f', title: 'Packing', blender: 'Blender packs UV islands.', notes: 'Tool A packs faster.', sources: ['https://docs.blender.org/x'] });
	});
});

describe('the sealed half', () => {
	it('round-trips through a throwaway key', async () => {
		const keys = await generateKeys();
		const data = selectPrivate([record], [{ id: 'f', title: 'T', decision: 'try it' }], { f: 'a' });
		const bytes = await seal(await importPublic(keys.spki), data);
		expect(await open(await importPrivate(keys.pkcs8), bytes)).toEqual(data);
		expect(data.families[0]).toEqual({ id: 'f', title: 'T', plan: 'try it', pick: 'a' });
	});
});

describe('the sealed half', () => {
	it('carries whole what the public page withheld', () => {
		const rec = [{ id: 'r', name: 'R', type: 't', summary: 'Held in the local demo library.' }];
		const pub = selectAssets(rec, []);
		expect(pub.index.items[0].summary).toBeNull();
		expect(selectPrivate(rec, [], {}, {}, pub.withheld).items.r.full).toEqual({ summary: rec[0].summary });
	});
	it('points at our small copy of the picture when there is one', () => {
		const r = { ...record, image: 'https://x.org/i.jpg' };
		expect(selectAssets([r], groups).index.items[0].thumb).toBeNull();
		expect(selectAssets([r], groups, { thumbs: new Set(['a']) }).index.items[0].thumb).toBe('/resources/thumbs/a.webp');
		expect(selectAssets([r], groups, { thumbs: new Set(['a']) }).index.items[0].image).toBe('https://x.org/i.jpg');
	});
});
