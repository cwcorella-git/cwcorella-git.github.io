import { describe, expect, it } from 'vitest';
import { categoriesOf, filterPapers, parseTags, type Paper } from './logic';

// Invented fixtures: no real paperwork belongs in this repo.
const paper = (over: Partial<Paper>): Paper => ({
	id: 'x', name: 'sample.pdf', ext: 'pdf', bytes: 1, mtimeMs: null, addedAt: '', category: 'Alpha',
	tags: [], also: [], deletedAt: null, viewable: true, ...over
});
const none = { query: '', category: '', tag: '', trashed: false };

describe('papers logic', () => {
	const list = [
		paper({ id: '1', category: 'Alpha/One', tags: ['red'] }),
		paper({ id: '2', category: 'Alphabet' }),
		paper({ id: '3', category: 'Beta', also: [{ name: 'copy.pdf', category: 'Alpha' }] }),
		paper({ id: '4', deletedAt: 'now' })
	];
	const ids = (f: Partial<typeof none>) => filterPapers(list, { ...none, ...f }).map((p) => p.id);

	it('a category takes its subfolders and noted copies, not look-alikes', () => {
		expect(ids({ category: 'Alpha' })).toEqual(['1', '3']);
	});
	it('search covers copy names and tags; trash is separate', () => {
		expect(ids({ query: 'copy' })).toEqual(['3']);
		expect(ids({ query: 'red one' })).toEqual(['1']);
		expect(ids({ trashed: true })).toEqual(['4']);
	});
	it('counts parents once per paper', () => {
		expect(categoriesOf(list)).toEqual([['Alpha', 2], ['Alpha/One', 1], ['Alphabet', 1], ['Beta', 1]]);
	});
	it('splits tags', () => expect(parseTags(' a, ,b c ')).toEqual(['a', 'b c']));
});
