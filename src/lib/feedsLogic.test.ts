import { describe, it, expect } from 'vitest';
import { safeUrl, itemsFor, ago, type FeedSnapshot } from './feedsLogic';

const snap: FeedSnapshot = {
	generated: 100,
	folders: [
		{ name: 'Tech', items: [{ title: 'a', url: 'https://a', feed: 'A', published: 10 }] },
		{ name: 'AI', items: [{ title: 'b', url: 'https://b', feed: 'B', published: 20 }] }
	]
};

describe('feedsLogic', () => {
	it('drops non-http(s) links', () => {
		expect(safeUrl('javascript:alert(1)')).toBe('');
		expect(safeUrl(null)).toBe('');
		expect(safeUrl('HTTPS://x.y')).toBe('HTTPS://x.y');
	});
	it('merges all folders newest first', () => {
		expect(itemsFor(snap, '').map((i) => i.title)).toEqual(['b', 'a']);
	});
	it('filters to one folder, unknown folder falls back to all', () => {
		expect(itemsFor(snap, 'Tech').map((i) => i.title)).toEqual(['a']);
		expect(itemsFor(snap, 'nope')).toHaveLength(2);
	});
	it('ago', () => {
		expect(ago(1000, 1000 - 7200)).toBe('2h ago');
		expect(ago(1000, 0)).toBe('');
	});
});
