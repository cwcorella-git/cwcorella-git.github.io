import { containerToEntry, dateFacts } from './containerLogic';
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

describe('undated tag', () => {
	const raw = { id: 'a', sha256: 's', name: 'IMG_20190704_153012.jpg', bytes: 1, ext: 'jpg', mtimeMs: Date.UTC(2023, 4, 2), added: '2026-01-01T00:00:00Z', width: 1, height: 1, exif: {}, user: {}, promoted: null, deriveError: null, trashed: false };
	it('ignores every date in the file, and lists them all the same', () => {
		expect(containerToEntry(raw as never).taken).toBe('2019-07-04T15:30:12');
		expect(containerToEntry({ ...raw, user: { tags: ['undated'] } } as never).taken).toBeNull();
		expect(dateFacts(raw as never).map((f) => f.label)).toEqual(['file name', 'file modified', 'added here']);
	});
});
