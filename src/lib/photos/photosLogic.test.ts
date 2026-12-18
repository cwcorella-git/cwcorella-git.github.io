import { describe, it, expect } from 'vitest';
import { emptyFilter, filterEntries, groupTimeline, describeDate, countBy, nextTagState, isFiltering, limitGroups, photosThrough, suggestTags, pickTag, dropTag, stillHidden, filterTagCounts, suggestEditTags, completeEditTag, isPlaylist, type PhotoEntry } from './photosLogic';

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

describe('infinite scroll windowing', () => {
	const many = Array.from({ length: 10 }, (_, i) => mk('m' + i, `2019-0${(i % 3) + 1}-0${(i % 9) + 1}`, 'day'));
	const g = groupTimeline(many, true);
	const count = (gs: ReturnType<typeof limitGroups>) => gs.reduce((n, y) => n + y.months.reduce((k, m) => k + m.items.length, 0), 0);
	it('cuts to exactly max photos, in timeline order, without empty sections', () => {
		for (const max of [0, 1, 4, 10, 99]) {
			const w = limitGroups(g, max);
			expect(count(w)).toBe(Math.min(max, 10));
			expect(w.every((y) => y.months.length > 0 && y.months.every((m) => m.items.length > 0))).toBe(true);
		}
		expect(ids(limitGroups(g, 3).flatMap((y) => y.months.flatMap((m) => m.items)))).toEqual(
			ids(g.flatMap((y) => y.months.flatMap((m) => m.items))).slice(0, 3));
	});
	it('does not mutate the full grouping', () => {
		limitGroups(g, 2);
		expect(count(g)).toBe(10);
	});
	it('photosThrough says how much a jump to a year must render', () => {
		const gg = groupTimeline(ALL, true);
		expect(photosThrough(gg, '2019')).toBe(2);
		expect(photosThrough(gg, '1998')).toBe(4);
		expect(photosThrough(gg, 'undated')).toBe(5);
	});
});

describe('tags from the search box', () => {
	const counts = countBy(ALL, (e) => e.tags); // family 3, lake 2, screenshot 1
	it('offers nothing for an empty or finished word', () => {
		expect(suggestTags('', counts, emptyFilter())).toEqual([]);
		expect(suggestTags('swam ', counts, emptyFilter())).toEqual([]);
	});
	it('matches the last word only: prefix before substring, then by use', () => {
		expect(suggestTags('swam la', counts, emptyFilter()).map(([t]) => t)).toEqual(['lake']);
		expect(suggestTags('a', counts, emptyFilter()).map(([t]) => t)).toEqual(['family', 'lake']);
		expect(suggestTags('s', counts, emptyFilter()).map(([t]) => t)).toEqual(['screenshot']);
	});
	it('does not offer a tag that is already included or excluded', () => {
		expect(suggestTags('la', counts, { include: ['lake'], exclude: [] })).toEqual([]);
		expect(suggestTags('fam', counts, { include: [], exclude: ['family'] })).toEqual([]);
	});
	it('picking keeps earlier words as text and combines with the tag', () => {
		const f = pickTag({ ...emptyFilter(), text: 'swam la' }, 'lake');
		expect(f.text).toBe('swam');
		expect(f.include).toEqual(['lake']);
		expect(ids(filterEntries(ALL, f))).toEqual(['b']);
	});
	it('picking a tag that was excluded flips it to include; dropTag clears either state', () => {
		const f = pickTag({ ...emptyFilter(), text: 'la', exclude: ['lake'] }, 'lake');
		expect(f.exclude).toEqual([]);
		expect(dropTag(f, 'lake').include).toEqual([]);
		expect(dropTag({ ...emptyFilter(), exclude: ['x'] }, 'x').exclude).toEqual([]);
	});
});

describe('tags in the edit form', () => {
	const counts: [string, number][] = [['family', 3], ['lake', 2], ['lakeside', 1], ['screenshot', 1]];
	it('offers the most used tags when nothing is typed, minus those already in the field', () => {
		expect(suggestEditTags('', counts).map(([t]) => t)).toEqual(['family', 'lake', 'lakeside', 'screenshot']);
		expect(suggestEditTags('family, ', counts).map(([t]) => t)).toEqual(['lake', 'lakeside', 'screenshot']);
	});
	it('continues the unfinished last tag: prefix first, and never offers what is already typed in full', () => {
		expect(suggestEditTags('family, lak', counts).map(([t]) => t)).toEqual(['lake', 'lakeside']);
		expect(suggestEditTags('lake', counts).map(([t]) => t)).toEqual(['lakeside']);
		expect(suggestEditTags('FAMILY, Lak', counts).map(([t]) => t)).toEqual(['lake', 'lakeside']);
	});
	it('completes the last tag and leaves the field ready for the next', () => {
		expect(completeEditTag('family, lak', 'lake')).toBe('family, lake, ');
		expect(completeEditTag('', 'lake')).toBe('lake, ');
	});
});

describe('hidden by default', () => {
	const a = mk('a', '2020-01-01', 'day', { tags: ['receipt'] });
	const b = mk('b', '2020-01-02', 'day', { tags: ['lake'] });
	it('leaves hidden-tag items out until the tag is included', () => {
		expect(filterEntries([a, b], emptyFilter(), ['receipt']).map((e) => e.id)).toEqual(['b']);
		expect(filterEntries([a, b], { ...emptyFilter(), include: ['receipt'] }, ['receipt']).map((e) => e.id)).toEqual(['a']);
	});
	it('stays hidden when the tag is only excluded, and with no hidden list nothing changes', () => {
		expect(filterEntries([a, b], { ...emptyFilter(), exclude: ['lake'] }, ['receipt'])).toEqual([]);
		expect(filterEntries([a, b], emptyFilter()).length).toBe(2);
	});
});

describe('show switches', () => {
	const hidden = ['personal', 'selfie'];
	const both = mk('both', '2020-01-01', 'day', { tags: ['personal', 'selfie'] });
	const plain = mk('plain', '2020-01-02', 'day', { tags: ['lake'] });
	const self = mk('self', '2020-01-03', 'day', { tags: ['selfie', 'porch'] });
	const all = [both, plain, self];
	const seen = (shown: string[]) => ids(filterEntries(all, emptyFilter(), stillHidden(hidden, shown)));
	it('mixes a switched-on tag back in, and needs every switch for a doubly tagged photo', () => {
		expect(seen([])).toEqual(['plain']);
		expect(seen(['selfie'])).toEqual(['plain', 'self']);
		expect(seen(['personal'])).toEqual(['plain']);
		expect(seen(['personal', 'selfie'])).toEqual(['both', 'plain', 'self']);
	});
	it('counts only visible tags, keeping hidden tags findable', () => {
		expect(filterTagCounts(all, [plain], hidden)).toEqual([['selfie', 2], ['lake', 1], ['personal', 1]]);
	});
});

describe('singles and playlists (long mixes)', () => {
	const long = mk('l', null, null, { durationSec: 3600 });
	const short = mk('s', null, null, { durationSec: 200 });
	it('20 minutes or more is a playlist, less is a single', () => {
		expect(isPlaylist(long)).toBe(true); expect(isPlaylist(short)).toBe(false);
		expect(isPlaylist(mk('e', null, null, { durationSec: 1200 }))).toBe(true);
		expect(isPlaylist(mk('d', null, null, { durationSec: 1199 }))).toBe(false);
	});
	it('with no length, a very large file counts as a mix', () => {
		const big = mk('b', null, null); big.orig.bytes = 90 * 1024 * 1024;
		expect(isPlaylist(big)).toBe(true);
		expect(isPlaylist(mk('n', null, null))).toBe(false);
	});
	it('the operator can mark either way, and the mark wins', () => {
		expect(isPlaylist({ ...short, tags: ['mix'] })).toBe(true);
		expect(isPlaylist({ ...long, tags: ['single'] })).toBe(false);
	});
	it('the mode filter keeps one kind', () => {
		const all = [long, short];
		expect(filterEntries(all, { ...emptyFilter(), mode: 'playlists' }).map((e) => e.id)).toEqual(['l']);
		expect(filterEntries(all, { ...emptyFilter(), mode: 'singles' }).map((e) => e.id)).toEqual(['s']);
		expect(filterEntries(all, emptyFilter())).toHaveLength(2);
	});
});

import { listTracks } from './photosLogic';
describe('listTracks (flat list, opt-in grouping)', () => {
	const t = (id: string, title: string, artist: string, album: string, d = 100, n?: number) =>
		({ id, title, people: [artist], album, albumArtist: '', durationSec: d, trackNo: n, orig: { name: id }, tags: [] }) as never;
	const xs = [t('1', 'b', 'Y', 'Al', 100, 2), t('2', 'a', 'X', 'Al2', 300, 1), t('3', 'c', 'Y', 'Al', 50, 1)];
	it('is one unlabelled section by default, sorted by artist then album then track', () => {
		const g = listTracks(xs, 'artist', '');
		expect(g).toHaveLength(1);
		expect(g[0].label).toBe('');
		expect(g[0].months[0].items.map((e) => e.id)).toEqual(['2', '3', '1']);
	});
	it('sorts by longest', () => expect(listTracks(xs, 'length', '')[0].months[0].items.map((e) => e.id)).toEqual(['2', '1', '3']));
	it('groups by album with the artist in the label', () => {
		const g = listTracks(xs, 'artist', 'album');
		expect(g.map((x) => x.label)).toEqual(['Al2 \u00b7 X', 'Al \u00b7 Y']);
		expect(g[1].months[0].items.map((e) => e.id)).toEqual(['3', '1']);
	});
	it('empty in, empty out', () => expect(listTracks([], 'artist', '')).toEqual([]));
});
