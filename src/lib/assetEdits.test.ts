import { describe, it, expect } from 'vitest';
import { applyEdits, applyPatch, fromAppState, noEdits, simplePrice } from './assetEdits';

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
	it('puts one job back to the catalog pick', () => {
		const both = applyPatch(applyPatch(noEdits(), { family: 'f', pick: null, accepted: true }), { family: 'g', pick: 'y' });
		const back = applyPatch(both, { family: 'f', pick: undefined, accepted: undefined });
		expect(back.plan).toEqual({ g: { pick: 'y' } });
		expect(applyEdits(data, both).families[0].edited).toBe(true);
		expect(applyEdits(data, back).families[0].edited).toBeUndefined();
	});
	it('reads the desktop app\'s state and drops what the site does not have', () => {
		const known = { records: new Set(['x', 'y']), families: new Set(['f', 'g']) };
		const app = {
			version: 1,
			records: { x: { status: 'shortlist', review: 'good' }, gone: { status: 'exclude' }, y: { status: 'odd' } },
			selections: { f: { record: 'y', source: 'user', accepted: true }, g: { record: null, source: 'catalog', accepted: false }, nope: { record: 'x' } }
		};
		const { edits, skipped } = fromAppState(app, known);
		expect(edits.records).toEqual({ x: { state: 'shortlist', review: 'good' } });
		expect(edits.plan).toEqual({ f: { pick: 'y', accepted: true } });
		expect(skipped).toBe(3);
		expect(fromAppState('junk', known)).toEqual({ edits: noEdits(), skipped: 0 });
	});
	it('lays imported edits over saved ones', () => {
		const saved = applyPatch(noEdits(), { record: 'x', state: 'review', review: 'mine' });
		const merged = applyPatch(saved, { merge: { records: { x: { state: 'shortlist' } }, plan: { f: { pick: 'y' } } } });
		expect(merged.records.x).toEqual({ state: 'shortlist', review: 'mine' });
		expect(merged.plan.f).toEqual({ pick: 'y' });
	});
	it('sums only a single dollar amount', () => {
		expect(simplePrice('$17 listed')).toBe(17);
		expect(simplePrice('$25 Lite; $50 Full')).toBeNull();
		expect(simplePrice('Free')).toBeNull();
	});
});
