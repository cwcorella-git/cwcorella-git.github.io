import { describe, it, expect } from 'vitest';
import { applyEdits, applyPatch, noEdits, simplePrice } from './assetEdits';

const data = { items: { x: { state: 'review', review: 'base' } }, families: [{ id: 'f', pick: 'x' }] };

describe('asset edits', () => {
	it('layers over the catalogue and can be taken back', () => {
		let e = applyPatch(noEdits(), { record: 'x', state: 'shortlist' });
		e = applyPatch(e, { record: 'x', review: 'mine' });
		expect(applyEdits(data, e).items.x).toEqual({ state: 'shortlist', review: 'mine' });
		e = applyPatch(e, { record: 'x', state: undefined });
		e = applyPatch(e, { record: 'x', review: undefined });
		expect(e).toEqual(noEdits());
	});
	it('tells "no product" from "the default"', () => {
		const none = applyPatch(noEdits(), { family: 'f', pick: null });
		expect(applyEdits(data, none).families[0].pick).toBeUndefined();
		const ticked = applyPatch(noEdits(), { family: 'f', accepted: true });
		expect(applyEdits(data, ticked).families[0]).toMatchObject({ pick: 'x', accepted: true, mine: false });
		expect(applyPatch(none, { resetPlan: true }).plan).toEqual({});
	});
	it('sums only a single dollar amount', () => {
		expect(simplePrice('$17 listed')).toBe(17);
		expect(simplePrice('$25 Lite; $50 Full')).toBeNull();
		expect(simplePrice('Free')).toBeNull();
	});
});
