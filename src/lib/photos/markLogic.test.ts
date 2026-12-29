import { describe, it, expect } from 'vitest';
import { markKeys, markMode } from './markLogic';
import { COLLECTIONS } from './collections';

describe('markKeys', () => {
	it('gives every hiding tag its own key in every collection', () => {
		for (const c of COLLECTIONS) {
			const keys = markKeys(c.hiddenByDefault).map((k) => k.key);
			expect(new Set(keys).size).toBe(keys.length);
		}
	});
});

describe('markMode', () => {
	it('adds to a mixed selection and removes only when all carry the tag', () => {
		expect(markMode([['nsfw'], []], 'nsfw')).toBe('add');
		expect(markMode([['nsfw'], ['nsfw', 'lake']], 'nsfw')).toBe('remove');
		expect(markMode([], 'nsfw')).toBe('add');
	});
});
