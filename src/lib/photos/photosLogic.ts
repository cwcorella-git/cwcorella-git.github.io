// Pure logic for the /photos viewer: filtering, timeline grouping, date wording.
// No I/O, no Svelte, so it is unit-tested. Entry shape = scripts/photos/lib.mjs entryFor().

export type Precision = 'exact' | 'day' | 'month' | 'year' | 'approx';
export type DateSource = 'manual' | 'exif' | 'filename' | 'mtime' | 'unknown';

export interface PhotoEntry {
	v: number;
	id: string;
	taken: string | null;
	precision: Precision | null;
	dateSource: DateSource;
	title: string; caption: string; note: string;
	tags: string[]; people: string[]; album: string; place: string;
	favorite: boolean; author: string; sourceUrl: string;
	gps: { lat: number; lon: number } | null;
	camera: { make: string | null; model: string | null; lens: string | null } | null;
	orig: { name: string; bytes: number; width: number | null; height: number | null; sha256: string };
	/** Arweave ids once promoted (sealed + timelocked); null while the photo is only in the container. */
	ar: { display: string; original: string } | null;
	sizes?: { display: number; thumb: number };
	added: string;
	/** Sound only: length in seconds (from the file's own tags). */
	durationSec?: number;
	/** Sound only: position on the record, and whose record it is. */
	discNo?: number;
	trackNo?: number;
	albumArtist?: string;
	/** Where the bytes live: the private container (editable) or the sealed capsule (read-only). */
	source?: 'container' | 'capsule';
}

import { isVideoName } from './containerLogic';

// ── filtering (tri-state tags as on the VG gallery: off -> include -> exclude -> off) ──
export type TagState = 'off' | 'include' | 'exclude';
export const nextTagState = (s: TagState): TagState => (s === 'off' ? 'include' : s === 'include' ? 'exclude' : 'off');

export interface Filter {
	text: string;
	include: string[];
	exclude: string[];
	people: string[];      // photo must include ALL
	album: string;         // '' = any
	from: string;          // 4-digit year or ''
	to: string;
	favoritesOnly: boolean;
	undatedOnly: boolean;
	media: '' | 'photos' | 'videos'; // '' = both
	mode?: '' | 'singles' | 'playlists'; // sound only: '' = both
}
export const emptyFilter = (): Filter => ({ text: '', include: [], exclude: [], people: [], album: '', from: '', to: '', favoritesOnly: false, undatedOnly: false, media: '', mode: '' });
export const isFiltering = (f: Filter): boolean => JSON.stringify(f) !== JSON.stringify(emptyFilter());

/** Sound: a "playlist" is one long file holding many songs (a mix). From 20 minutes up, unless the operator marked it. */
export const MIX_MIN_SEC = 20 * 60;
const MIX_MIN_BYTES = 60 * 1024 * 1024; // when no length is known (ogg, opus, aac): a file this big is a mix
export function isPlaylist(e: Pick<PhotoEntry, 'tags' | 'durationSec' | 'orig'>): boolean {
	if (e.tags.includes('single')) return false;
	if (e.tags.includes('mix')) return true;
	return e.durationSec ? e.durationSec >= MIX_MIN_SEC : e.orig.bytes >= MIX_MIN_BYTES;
}

export const yearOf = (e: PhotoEntry): string | null => (e.taken && /^\d{4}/.test(e.taken) ? e.taken.slice(0, 4) : null);

const haystack = (e: PhotoEntry): string =>
	[e.title, e.caption, e.note, e.place, e.album, e.author, e.orig.name, ...e.people, ...e.tags,
		e.camera?.make, e.camera?.model].filter(Boolean).join(' ').toLowerCase();

/**
 * `hidden` = tags hidden by default (e.g. screenshots, receipts): an entry carrying one is left out of the timeline
 * until that tag is asked for by including it. Excluding or ignoring it keeps it hidden.
 */
export function matches(e: PhotoEntry, f: Filter, hidden: readonly string[] = []): boolean {
	if (isHidden(e, f.include, hidden)) return false;
	if (f.exclude.some((t) => e.tags.includes(t))) return false;
	if (!f.include.every((t) => e.tags.includes(t))) return false;
	if (!f.people.every((p) => e.people.includes(p))) return false;
	if (f.album && e.album !== f.album) return false;
	if (f.favoritesOnly && !e.favorite) return false;
	if (f.media && (f.media === 'videos') !== isVideoName(e.orig.name)) return false;
	if (f.mode && (f.mode === 'playlists') !== isPlaylist(e)) return false;
	const y = yearOf(e);
	if (f.undatedOnly && y) return false;
	if (f.from && (!y || y < f.from)) return false;
	if (f.to && (!y || y > f.to)) return false;
	// every word must appear somewhere (order-free AND search)
	const words = f.text.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length) { const h = haystack(e); if (!words.every((w) => h.includes(w))) return false; }
	return true;
}

export const filterEntries = (all: PhotoEntry[], f: Filter, hidden: readonly string[] = []): PhotoEntry[] => all.filter((e) => matches(e, f, hidden));

// ── hidden tags ──
/** An entry is hidden while ANY hidden tag it carries is neither switched on nor included. */
export const isHidden = (e: PhotoEntry, include: readonly string[], hidden: readonly string[]): boolean =>
	hidden.some((t) => e.tags.includes(t) && !include.includes(t));

/** The hidden tags still in force, given the ones switched to "show". */
export const stillHidden = (hidden: readonly string[], shown: readonly string[]): string[] => hidden.filter((t) => !shown.includes(t));

/**
 * Tag counts for the filter controls: only what can currently be seen, so a hidden photo does not give away its
 * other tags. The hidden tags themselves keep their full count, so they can still be searched for.
 */
export function filterTagCounts(all: PhotoEntry[], pool: PhotoEntry[], hidden: readonly string[]): [string, number][] {
	const seen = new Map(countBy(pool, (e) => e.tags));
	for (const [t, n] of countBy(all, (e) => e.tags)) if (hidden.includes(t)) seen.set(t, n);
	return [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ── tags from the search box ──
// Typing "lak" offers the tag "lake"; picking it moves it out of the text and into the tag filter, so text and
// tags combine. The word being typed is the LAST one, so earlier words stay as text.
const lastWord = (text: string): string => (text.match(/(\S*)$/)?.[1] ?? '').toLowerCase();

/**
 * Tags matching the word being typed, best first (prefix before substring, then most used). Tags already in the
 * filter are not offered again. `counts` is [tag, n] sorted as countBy returns it.
 */
export function suggestTags(text: string, counts: [string, number][], f: Pick<Filter, 'include' | 'exclude'>, limit = 8): [string, number][] {
	const w = lastWord(text);
	if (!w) return [];
	const taken = new Set([...f.include, ...f.exclude]);
	const hit = (t: string) => t.toLowerCase().indexOf(w);
	return counts
		.filter(([t]) => !taken.has(t) && hit(t) >= 0)
		.sort((a, b) => Number(hit(a[0]) !== 0) - Number(hit(b[0]) !== 0) || b[1] - a[1] || a[0].localeCompare(b[0]))
		.slice(0, limit);
}

/** Pick a suggestion: drop the typed word from the text and include the tag. Everything else is kept. */
export function pickTag(f: Filter, tag: string): Filter {
	return {
		...f,
		text: f.text.replace(/\S*$/, '').trimEnd(),
		include: f.include.includes(tag) ? f.include : [...f.include, tag],
		exclude: f.exclude.filter((t) => t !== tag)
	};
}

/** Remove a tag from the filter, whichever state it was in. */
export const dropTag = (f: Filter, tag: string): Filter => ({ ...f, include: f.include.filter((t) => t !== tag), exclude: f.exclude.filter((t) => t !== tag) });

/** Counts for the filter controls, over the given entries. Sorted by count, then name. */
export function countBy(entries: PhotoEntry[], pick: (e: PhotoEntry) => string[]): [string, number][] {
	const c = new Map<string, number>();
	for (const e of entries) for (const v of pick(e)) c.set(v, (c.get(v) ?? 0) + 1);
	return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ── timeline ──
export interface MonthGroup { key: string; label: string; items: PhotoEntry[] }
export interface YearGroup { key: string; label: string; count: number; months: MonthGroup[] }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT = MONTHS.map((m) => m.slice(0, 3));

const cmp = (a: PhotoEntry, b: PhotoEntry) => (a.taken ?? '').localeCompare(b.taken ?? '') || a.id.localeCompare(b.id);

/**
 * Year sections containing month sections. A photo known only to the year goes in "<year> · month unknown"
 * (it is not invented into January). Undated photos form one final section, whichever way the timeline runs.
 */
export function groupTimeline(entries: PhotoEntry[], newestFirst = true): YearGroup[] {
	const years = new Map<string, Map<string, PhotoEntry[]>>();
	const undated: PhotoEntry[] = [];
	for (const e of [...entries].sort(cmp)) {
		const y = yearOf(e);
		if (!y) { undated.push(e); continue; }
		const hasMonth = e.precision !== 'year' && /^\d{4}-\d{2}/.test(e.taken ?? '');
		const mk = hasMonth ? e.taken!.slice(0, 7) : `${y}-00`;
		const ym = years.get(y) ?? years.set(y, new Map()).get(y)!;
		(ym.get(mk) ?? ym.set(mk, []).get(mk)!).push(e);
	}
	const label = (mk: string) => (mk.endsWith('-00') ? `${mk.slice(0, 4)} · month unknown` : `${MONTHS[+mk.slice(5, 7) - 1]} ${mk.slice(0, 4)}`);
	let out: YearGroup[] = [...years].map(([y, ym]) => {
		let months: MonthGroup[] = [...ym].sort((a, b) => a[0].localeCompare(b[0])).map(([key, items]) => ({ key, label: label(key), items }));
		if (newestFirst) months = months.reverse().map((m) => ({ ...m, items: [...m.items].reverse() }));
		return { key: y, label: y, count: months.reduce((n, m) => n + m.items.length, 0), months };
	});
	out.sort((a, b) => a.key.localeCompare(b.key));
	if (newestFirst) out.reverse();
	if (undated.length) out.push({ key: 'undated', label: 'undated', count: undated.length, months: [{ key: 'undated', label: 'no date', items: newestFirst ? undated.reverse() : undated }] });
	return out;
}

// ── sound: artist sections containing albums, in record order ──
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
/** A missing name sorts after every real one. */
const byNameBlankLast = (a: string, b: string) => Number(!a) - Number(!b) || byName(a, b);
const trackOrder = (a: PhotoEntry, b: PhotoEntry) =>
	(a.discNo ?? 1) - (b.discNo ?? 1) || (a.trackNo ?? Infinity) - (b.trackNo ?? Infinity) || byName(a.title || a.orig.name, b.title || b.orig.name) || a.id.localeCompare(b.id);

/** The same section shape as the timeline, so the list, lazy rendering and the play queue need no second path. */
export function groupAlbums(entries: PhotoEntry[]): YearGroup[] {
	const artists = new Map<string, Map<string, PhotoEntry[]>>();
	for (const e of entries) {
		const artist = e.albumArtist || e.people[0] || '';
		const albums = artists.get(artist) ?? artists.set(artist, new Map()).get(artist)!;
		(albums.get(e.album) ?? albums.set(e.album, []).get(e.album)!).push(e);
	}
	return [...artists].sort((a, b) => byNameBlankLast(a[0], b[0])).map(([artist, albums]) => {
		const months = [...albums].sort((a, b) => byNameBlankLast(a[0], b[0]))
			.map(([album, items]) => ({ key: `${artist}\u0000${album}`, label: album || 'no album', items: items.sort(trackOrder) }));
		return { key: `artist:${artist}`, label: artist || 'unknown artist', count: months.reduce((n, m) => n + m.items.length, 0), months };
	});
}

export type TrackSort = 'artist' | 'title' | 'album' | 'length' | 'added';
export type TrackGroup = '' | 'artist' | 'album';
const artistOf = (e: PhotoEntry) => e.albumArtist || e.people[0] || '';
const titleOf = (e: PhotoEntry) => e.title || e.orig.name;
const SORTS: Record<TrackSort, (a: PhotoEntry, b: PhotoEntry) => number> = {
	artist: (a, b) => byNameBlankLast(artistOf(a), artistOf(b)) || byNameBlankLast(a.album, b.album) || trackOrder(a, b),
	title: (a, b) => byName(titleOf(a), titleOf(b)) || a.id.localeCompare(b.id),
	album: (a, b) => byNameBlankLast(a.album, b.album) || byNameBlankLast(artistOf(a), artistOf(b)) || trackOrder(a, b),
	length: (a, b) => (b.durationSec ?? 0) - (a.durationSec ?? 0) || a.id.localeCompare(b.id),
	added: (a, b) => cmp(b, a)
};

/**
 * The track list as one dense table by default (`group` empty): a single unlabelled section, sorted by column.
 * Grouping is opt-in. Same section shape as the timeline, so lazy rendering and the play queue need no second path.
 */
export function listTracks(entries: PhotoEntry[], sort: TrackSort, group: TrackGroup): YearGroup[] {
	const sorted = [...entries].sort(SORTS[sort]);
	if (!group) return sorted.length ? [{ key: 'all', label: '', count: sorted.length, months: [{ key: 'all', label: '', items: sorted }] }] : [];
	const by = new Map<string, PhotoEntry[]>();
	for (const e of sorted) {
		const k = group === 'artist' ? artistOf(e) : `${e.album}\u0000${group === 'album' ? artistOf(e) : ''}`;
		(by.get(k) ?? by.set(k, []).get(k)!).push(e);
	}
	return [...by].map(([k, items]) => {
		const label = group === 'artist' ? k || 'unknown artist' : `${items[0].album || 'no album'}${artistOf(items[0]) ? ' \u00b7 ' + artistOf(items[0]) : ''}`;
		if (group === 'album') items.sort(trackOrder);
		return { key: `${group}:${k}`, label, count: items.length, months: [{ key: k, label: '', items }] };
	});
}

// ── wording ──
export function describeDate(e: Pick<PhotoEntry, 'taken' | 'precision'>): string {
	const t = e.taken;
	if (!t) return 'undated';
	const [y, m, d] = [t.slice(0, 4), t.slice(5, 7), t.slice(8, 10)];
	if (e.precision === 'year' || !m) return y;
	if (e.precision === 'month' || !d) return `${SHORT[+m - 1]} ${y}`;
	const day = `${+d} ${SHORT[+m - 1]} ${y}`;
	const time = t.slice(11, 16);
	return e.precision === 'exact' && time ? `${day}, ${time}` : day;
}

export const SOURCE_LABEL: Record<DateSource, string> = {
	manual: 'dated by hand', exif: 'from the camera', filename: 'from the file name', mtime: 'last modified (earliest trace)', unknown: 'no date found'
};

export const formatBytes = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

// ── infinite scroll: render the timeline in chunks ──
/** The first `max` photos of the timeline, whole-group aware: sections keep their counts, items are cut. */
export function limitGroups(groups: YearGroup[], max: number): YearGroup[] {
	let left = max;
	const out: YearGroup[] = [];
	for (const y of groups) {
		if (left <= 0) break;
		const months: MonthGroup[] = [];
		for (const m of y.months) {
			if (left <= 0) break;
			const items = m.items.slice(0, left);
			left -= items.length;
			months.push({ ...m, items });
		}
		out.push({ ...y, months });
	}
	return out;
}

/** How many photos come before the end of the group with this key: what a "jump to year" must render. */
export function photosThrough(groups: YearGroup[], key: string): number {
	let n = 0;
	for (const y of groups) { n += y.count; if (y.key === key) return n; }
	return n;
}

// ── tags in the edit form ("family, lake, 19" -> offer existing tags for the unfinished last one) ──
const lastSegment = (value: string): string => (value.split(',').pop() ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Existing tags that continue the tag being typed, not already in the field. With nothing typed: the most used. */
export function suggestEditTags(value: string, counts: [string, number][], limit = 8): [string, number][] {
	const typed = lastSegment(value);
	const have = new Set(value.split(',').slice(0, -1).map((t) => t.trim().toLowerCase()));
	// a finished tag (the field ends in a comma, or the segment is already a whole tag) is not offered again
	return counts
		.filter(([t]) => !have.has(t) && t !== typed && (!typed || t.includes(typed)))
		.sort((a, b) => Number(!!typed && !a[0].startsWith(typed)) - Number(!!typed && !b[0].startsWith(typed)) || b[1] - a[1] || a[0].localeCompare(b[0]))
		.slice(0, limit);
}

/** Replace the tag being typed with a chosen one and leave the field ready for the next. */
export function completeEditTag(value: string, tag: string): string {
	const done = value.split(',').slice(0, -1).map((t) => t.trim()).filter(Boolean);
	return [...done, tag].join(', ') + ', ';
}
