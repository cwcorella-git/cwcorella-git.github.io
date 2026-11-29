import { describe, it, expect } from 'vitest';
import { emptyFilter, filterEntries, groupTimeline, describeDate, countBy, nextTagState, isFiltering, type PhotoEntry } from './photosLogic';

const mk = (id: string, taken: string | null, precision: PhotoEntry['precision'], over: Partial<PhotoEntry> = {}): PhotoEntry => ({
	v: 1, id, taken, precision, dateSource: taken ? 'exif' : 'unknown', title: '', caption: '', note: '', tags: [], people: [], album: '', place: '',
	favorite: false, author: '', sourceUrl: '', gps: null, camera: null,
	orig: { name: id + '.jpg', bytes: 1000, width: 10, height: 10, sha256: id }, ar: { display: 'd' + id, original: 'o' + id },
	sizes: { display: 1, thumb: 1 }, added: '2026-11-29', ...over
});

const A = mk('a', '2019-07-04T15:30:12', 'exact', { tags: ['family', 'lake'], people: ['Dad'], title: 'Lake day', favorite: true });
const B = mk('b', '2019-07-20', 'day', { tags: ['lake'], album: 'summers', note: 'swam out to the dock' });
const C = mk('c', '1998-07', 'month', { tags: ['family'], place: 'Tahoe' });
const D = mk('d', '1998', 'year', { tags: ['screenshot'] });
const E = mk('e', null, null, { tags: ['family'] });
const ALL = [A, B, C, D, E];
const ids = (l: PhotoEntry[]) => l.map((e) => e.id);

describe('filter', () => {
	it('empty filter keeps everything and is not "filtering"', () => {
		expect(filterEntries(ALL, emptyFilter())).toHaveLength(5);
		expect(isFiltering(emptyFilter())).toBe(false);
	});
	it('include tags are AND, exclude drops', () => {
		expect(ids(filterEntries(ALL, { ...emptyFilter(), include: ['family', 'lake'] }))).toEqual(['a']);
		expect(ids(filterEntries(ALL, { ...emptyFilter(), include: ['family'], exclude: ['lake'] }))).toEqual(['c', 'e']);
	});
	it('text is order-free AND over title, note, place, people, tags, file name', () => {
		expect(ids(filterEntries(ALL, { ...emptyFilter(), text: 'dock swam' }))).toEqual(['b']);
		expect(ids(filterEntries(ALL, { ...emptyFilter(), text: 'TAHOE' }))).toEqual(['c']);
		expect(ids(filterEntries(ALL, { ...emptyFilter(), text: 'dad lake' }))).toEqual(['a']);
		expect(ids(filterEntries(ALL, { ...emptyFilter(), text: 'e.jpg' }))).toEqual(['e']);
		expect(filterEntries(ALL, { ...emptyFilter(), text: 'nothing like this' })).toEqual([]);
	});
	it('year range excludes undated; undated-only finds them', () => {
		expect(ids(filterEntries(ALL, { ...emptyFilter(), from: '1998', to: '1998' }))).toEqual(['c', 'd']);
		expect(ids(filterEntries(ALL, { ...emptyFilter(), from: '1999' }))).toEqual(['a', 'b']);
		expect(ids(filterEntries(ALL, { ...emptyFilter(), undatedOnly: true }))).toEqual(['e']);
	});
	it('album, people, favourites', () => {
		expect(ids(filterEntries(ALL, { ...emptyFilter(), album: 'summers' }))).toEqual(['b']);
		expect(ids(filterEntries(ALL, { ...emptyFilter(), people: ['Dad'] }))).toEqual(['a']);
		expect(ids(filterEntries(ALL, { ...emptyFilter(), favoritesOnly: true }))).toEqual(['a']);
	});
	it('tag state cycles off -> include -> exclude -> off', () => {
		expect(nextTagState('off')).toBe('include');
		expect(nextTagState('include')).toBe('exclude');
		expect(nextTagState('exclude')).toBe('off');
	});
	it('counts sort by count then name', () => {
		expect(countBy(ALL, (e) => e.tags)).toEqual([['family', 3], ['lake', 2], ['screenshot', 1]]);
	});
});

describe('timeline', () => {
	it('newest first: years, months and items all descend; undated last', () => {
		const g = groupTimeline(ALL, true);
		expect(g.map((y) => y.key)).toEqual(['2019', '1998', 'undated']);
		expect(g[0].months.map((m) => m.label)).toEqual(['July 2019']);
		expect(ids(g[0].months[0].items)).toEqual(['b', 'a']);
		expect(g[0].count).toBe(2);
	});
	it('oldest first reverses everything except undated stays last', () => {
		const g = groupTimeline(ALL, false);
		expect(g.map((y) => y.key)).toEqual(['1998', '2019', 'undated']);
		expect(ids(g[0].months.flatMap((m) => m.items))).toEqual(['d', 'c']); // month-unknown group sorts before July
		expect(ids(g[1].months[0].items)).toEqual(['a', 'b']);
	});
	it('a year-only photo is not invented into January', () => {
		const g = groupTimeline([C, D], false)[0];
		expect(g.months.map((m) => m.label)).toEqual(['1998 · month unknown', 'July 1998']);
	});
	it('does not mutate its input and handles empty', () => {
		const copy = [...ALL];
		groupTimeline(ALL);
		expect(ALL).toEqual(copy);
		expect(groupTimeline([])).toEqual([]);
	});
});

describe('describeDate', () => {
	it('words follow precision, with no invented detail', () => {
		expect(describeDate(A)).toBe('4 Jul 2019, 15:30');
		expect(describeDate(B)).toBe('20 Jul 2019');
		expect(describeDate(C)).toBe('Jul 1998');
		expect(describeDate(D)).toBe('1998');
		expect(describeDate(E)).toBe('undated');
	});
});
