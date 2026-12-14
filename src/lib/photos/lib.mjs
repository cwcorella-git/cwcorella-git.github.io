// Pure logic for the local photo library tool (no I/O, so it is testable).
// Spec: docs/superpowers/specs/2026-11-28-photo-capsule.md
//
// Date rule (borrowed from the VG gallery, which learned it the hard way):
//   manual  >  exif (embedded capture metadata)  >  filename  >  undated
// A file's modified time is the LAST resort (changed 2026-11-29): below manual, exif and filename,
// it fills an otherwise-undated photo, labelled dateSource 'mtime'. It is also used to sanity-check.

export const SCHEMA = 1;
export const MIN_YEAR = 1826; // first photograph; anything earlier is a corrupt field
const PHOTO_EXT = new Set(['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'tif', 'tiff', 'gif', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'orf', 'rw2']);
export const isPhotoName = (name) => PHOTO_EXT.has(name.split('.').pop().toLowerCase());

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** A calendar date/time that is real, not just well-shaped. */
export function validParts(y, mo, d, h = 0, mi = 0, s = 0, now = new Date()) {
	if (y < MIN_YEAR || y > now.getUTCFullYear() + 1) return false;
	if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || s > 60) return false;
	const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
	return d <= dim;
}

/**
 * EXIF "2019:07:04 15:30:12" (+ optional "+02:00" offset, optional subsecond digits)
 * -> "2019-07-04T15:30:12[.sss][+02:00]". Wall-clock time: no offset is invented when
 * the camera did not record one. Returns null for zeroed or impossible values.
 */
export function parseExifDate(raw, offset, subsec, now = new Date()) {
	if (typeof raw !== 'string') return null;
	const m = raw.trim().match(/^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?\s*(Z|[+-]\d{2}:?\d{2})?$/);
	if (!m) return null;
	const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
	if (!validParts(y, mo, d, h, mi, s, now)) return null;
	// A video whose date was never set holds QuickTime's zero, 1904-01-01 (the day before, once shifted to a local zone).
	if ((y === 1904 && mo === 1 && d === 1) || (y === 1903 && mo === 12 && d === 31)) return null;
	let out = `${pad(y, 4)}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}`;
	const frac = m[7] || (subsec != null ? String(subsec) : '');
	if (/^\d{1,3}$/.test(frac)) out += '.' + frac.padEnd(3, '0');
	const off = m[8] || (typeof offset === 'string' ? offset : '');
	const om = off.match(/^(Z|[+-]\d{2}:?\d{2})$/);
	if (om) out += om[1] === 'Z' ? 'Z' : om[1].length === 5 ? om[1].slice(0, 3) + ':' + om[1].slice(3) : om[1];
	return out;
}

/** Dates in file names: IMG_20190704_153012, 2019-07-04 15.30.12, PXL_20210131_..., Screenshot_2020-01-02-... */
export function dateFromFilename(name, now = new Date()) {
	const base = name.replace(/\.[^.]+$/, '');
	let m = base.match(/(?:^|[^0-9])((?:19|20)\d{2})[-_.]?(\d{2})[-_.]?(\d{2})[-_. T]?(?:(\d{2})[-_.:]?(\d{2})[-_.:]?(\d{2})\d{0,3})?(?!\d)/);
	if (!m) return null;
	const [y, mo, d] = [m[1], m[2], m[3]].map(Number);
	const hasT = m[4] !== undefined;
	const [h, mi, s] = hasT ? [m[4], m[5], m[6]].map(Number) : [0, 0, 0];
	if (!validParts(y, mo, d, h, mi, s, now)) return null;
	const day = `${pad(y, 4)}-${pad(mo)}-${pad(d)}`;
	return hasT ? { taken: `${day}T${pad(h)}:${pad(mi)}:${pad(s)}`, precision: 'exact' } : { taken: day, precision: 'day' };
}

const PRECISIONS = ['exact', 'day', 'month', 'year', 'approx'];

/** Normalise a user-entered date ("1998", "1998-07", "1998-07-04", full ISO) -> {taken, precision}. */
export function parseManualDate(input, now = new Date()) {
	if (typeof input !== 'string') return null;
	const s = input.trim();
	let m;
	if ((m = s.match(/^(\d{4})$/))) return validParts(+m[1], 1, 1, 0, 0, 0, now) ? { taken: m[1], precision: 'year' } : null;
	if ((m = s.match(/^(\d{4})-(\d{2})$/))) return validParts(+m[1], +m[2], 1, 0, 0, 0, now) ? { taken: s, precision: 'month' } : null;
	if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return validParts(+m[1], +m[2], +m[3], 0, 0, 0, now) ? { taken: s, precision: 'day' } : null;
	const full = parseExifDate(s.replace('T', ' '), null, null, now);
	return full ? { taken: full, precision: 'exact' } : null;
}
export const isPrecision = (p) => PRECISIONS.includes(p);

/**
 * Resolve the one effective date.
 * `auto.exifTaken` / `auto.fileNameDate` come from the tool; `user.manualDate` is a human's word.
 * Returns {taken, precision, dateSource, warnings}.
 */
export function resolveDate({ manual, exifTaken, exifRaw, fileName, mtimeMs }) {
	const warnings = [];
	// The file carried a date field but it was zeroed/impossible/future: say so, never guess.
	if (exifRaw && !exifTaken) warnings.push('exif-rejected');
	let r;
	if (manual) r = { taken: manual.taken, precision: manual.precision, dateSource: 'manual' };
	else if (exifTaken) r = { taken: exifTaken, precision: 'exact', dateSource: 'exif' };
	else if (fileName) r = { taken: fileName.taken, precision: fileName.precision, dateSource: 'filename' };
	else {
		// Last resort (operator's rule, as in the VG galleries): many files are copies of copies, so the
		// file's own modified time is the only trace left. It is the earliest date the file carries, so it
		// surfaces, labelled 'mtime' and day-precise, below every real capture date. 1980 floor rejects epoch zero.
		const m = mtimeMs ? new Date(mtimeMs) : null;
		if (m && !Number.isNaN(m.getTime()) && m.getUTCFullYear() >= 1980 && mtimeMs <= Date.now() + 864e5) {
			r = { taken: `${m.getUTCFullYear()}-${pad(m.getUTCMonth() + 1)}-${pad(m.getUTCDate())}`, precision: 'day', dateSource: 'mtime' };
		} else r = { taken: null, precision: null, dateSource: 'unknown' };
	}
	// Physical check, as in the VG backfill: a capture date later than the file's own mtime means
	// the file was rewritten without its date, or the camera clock was wrong. Flag, never fix.
	if (r.taken && mtimeMs && r.dateSource !== 'manual' && r.dateSource !== 'mtime') {
		const t = Date.parse(r.taken);
		if (!Number.isNaN(t) && t - mtimeMs > 36 * 3600e3) warnings.push('date-after-mtime');
	}
	if (exifTaken && fileName && exifTaken.slice(0, 10) !== fileName.taken.slice(0, 10)) warnings.push('exif-disagrees-with-filename');
	return { ...r, warnings };
}

/** Empty user-owned block. The tool never overwrites anything in here. */
export const blankUser = () => ({
	title: '', caption: '', note: '', tags: [], people: [], album: '', place: '', favorite: false, author: '', sourceUrl: '', manualDate: null
});

/** Sidecar = { v, user (human), auto (tool) }. Rescan replaces `auto`, keeps `user` exactly. */
export function mergeSidecar(existing, auto) {
	const user = { ...blankUser(), ...(existing?.user ?? {}) };
	return { v: SCHEMA, id: auto.id, user, auto };
}

/** Collapse a tag/people list: trim, lowercase tags, drop empties and repeats. */
export const cleanTags = (list) => [...new Set(list.map((t) => t.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean))].sort();

/** Tri-state filter (VG): include = AND, exclude = drop, hiddenByDefault tags hide unless included. */
export function matchesFilter(entry, { include = [], exclude = [], hidden = [] } = {}) {
	const tags = entry.user.tags;
	if (exclude.some((t) => tags.includes(t))) return false;
	if (!include.every((t) => tags.includes(t))) return false;
	const hid = hidden.filter((t) => tags.includes(t) && !include.includes(t));
	return hid.length === 0;
}

/** Effective view of a sidecar, as the index will carry it. */
export function effective(sc, mtimeMs) {
	const manual = sc.user.manualDate;
	const d = resolveDate({ manual, exifTaken: sc.auto.exifTaken, exifRaw: sc.auto.exifRaw, fileName: sc.auto.fileNameDate, mtimeMs });
	return { ...d, tags: sc.user.tags };
}

/** Shard a photo lives in: its year, or "undated". Manual dates move it; promote --sync re-files it. */
export const shardKey = (taken) => (taken && /^\d{4}/.test(taken) ? taken.slice(0, 4) : 'undated');

/**
 * The record the encrypted index carries (spec field list). Built only from the sidecar, so a
 * later `promote --sync` republishes edits to tags, text and dates without touching Arweave.
 */
export function entryFor(sc) {
	const e = effective(sc, sc.auto.mtimeMs);
	const u = sc.user, a = sc.auto, s = sc.sealed;
	return {
		v: SCHEMA,
		id: a.id,
		taken: e.taken, precision: e.precision, dateSource: e.dateSource,
		title: u.title, caption: u.caption, note: u.note,
		tags: u.tags, people: u.people, album: u.album, place: u.place,
		favorite: u.favorite, author: u.author, sourceUrl: u.sourceUrl,
		gps: a.gps, camera: a.camera,
		orig: { name: a.name, bytes: a.bytes, width: a.width, height: a.height, sha256: a.sha256 },
		ar: { display: s.ar.display, original: s.ar.original },
		sizes: { display: s.displayBytes, thumb: s.thumbBytes },
		added: s.at.slice(0, 10)
	};
}
