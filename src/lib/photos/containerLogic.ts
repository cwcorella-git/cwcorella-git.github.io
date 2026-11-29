// Pure logic for the private photo container (library-api /photos): turning the server's record
// into the page's PhotoEntry, validating drops, and shaping edits. No I/O, so it is unit-tested.
// Dates are resolved HERE (with the one shared rule in lib.mjs), never on the server.
import { parseExifDate, dateFromFilename, resolveDate, parseManualDate, cleanTags } from './lib.mjs';
import type { PhotoEntry } from './photosLogic';

export interface RawPhoto {
	id: string; sha256: string; name: string; bytes: number; ext: string;
	mtimeMs: number | null; added: string; width: number | null; height: number | null;
	exif: Record<string, unknown>;
	user: Partial<EditableUser>;
	promoted: { at: string; display: string; original: string } | null;
	deriveError: string | null; trashed: boolean;
}

export interface EditableUser {
	title: string; caption: string; note: string; tags: string[]; people: string[];
	album: string; place: string; favorite: boolean; author: string; sourceUrl: string;
	manualDate: { taken: string; precision: string } | null;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function containerToEntry(r: RawPhoto): PhotoEntry {
	const u = r.user ?? {};
	const x = r.exif ?? {};
	const exifRaw = x.DateTimeOriginal ?? x.CreateDate ?? null;
	const d = resolveDate({
		manual: (u.manualDate as never) ?? null,
		exifTaken: parseExifDate(exifRaw, x.OffsetTimeOriginal ?? x.OffsetTime, x.SubSecTimeOriginal),
		exifRaw,
		fileName: dateFromFilename(r.name),
		mtimeMs: r.mtimeMs
	});
	const lat = num(x.GPSLatitude), lon = num(x.GPSLongitude);
	const camera = x.Make || x.Model || x.LensModel
		? { make: str(x.Make) || null, model: str(x.Model) || null, lens: str(x.LensModel) || null } : null;
	return {
		v: 1, id: r.id,
		taken: d.taken, precision: d.precision, dateSource: d.dateSource,
		title: str(u.title), caption: str(u.caption), note: str(u.note),
		tags: u.tags ?? [], people: u.people ?? [], album: str(u.album), place: str(u.place),
		favorite: !!u.favorite, author: str(u.author), sourceUrl: str(u.sourceUrl),
		gps: lat !== null && lon !== null && !(lat === 0 && lon === 0) ? { lat, lon } : null,
		camera,
		orig: { name: r.name, bytes: r.bytes, width: r.width, height: r.height, sha256: r.sha256 },
		ar: r.promoted ? { display: r.promoted.display, original: r.promoted.original } : null,
		added: r.added.slice(0, 10),
		source: 'container'
	};
}

// ── drops ──
export const MAX_UPLOAD_BYTES = 400 * 1024 * 1024; // keep equal to MAX_BYTES in library-api photos.py
const EXT = new Set(['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'tif', 'tiff', 'gif', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'orf', 'rw2']);
export const ACCEPT = [...EXT].map((e) => '.' + e).join(',') + ',image/*';

export function rejectReason(f: { name: string; size: number }): string | null {
	const e = f.name.includes('.') ? f.name.split('.').pop()!.toLowerCase() : '';
	if (!EXT.has(e)) return 'not a supported photo type';
	if (f.size === 0) return 'empty file';
	if (f.size > MAX_UPLOAD_BYTES) return 'over 400 MB';
	return null;
}

/** Split a drop into files worth uploading and files to report, skipping hidden files like .DS_Store. */
export function acceptFiles<T extends { name: string; size: number }>(files: T[]): { ok: T[]; rejected: { name: string; reason: string }[] } {
	const ok: T[] = [], rejected: { name: string; reason: string }[] = [];
	for (const f of files) {
		if (f.name.startsWith('.')) continue;
		const why = rejectReason(f);
		if (why) rejected.push({ name: f.name, reason: why }); else ok.push(f);
	}
	return { ok, rejected };
}

// ── edits ──
export interface EditForm { title: string; caption: string; note: string; tags: string; people: string; album: string; place: string; favorite: boolean; author: string; sourceUrl: string; date: string }

export const formFromEntry = (e: PhotoEntry, manual: { taken: string } | null | undefined): EditForm => ({
	title: e.title, caption: e.caption, note: e.note, tags: e.tags.join(', '), people: e.people.join(', '),
	album: e.album, place: e.place, favorite: e.favorite, author: e.author, sourceUrl: e.sourceUrl,
	date: manual?.taken ?? ''
});

const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

/** The PUT body, or an error string for the form to show. An empty date field clears a manual date. */
export function payloadFromForm(f: EditForm): { ok: true; body: EditableUser } | { ok: false; error: string } {
	let manualDate: EditableUser['manualDate'] = null;
	if (f.date.trim()) {
		const md = parseManualDate(f.date.trim());
		if (!md) return { ok: false, error: 'date: use 1998, 1998-07, 1998-07-04 or 1998-07-04T15:30:00' };
		manualDate = md;
	}
	if (f.sourceUrl.trim() && !/^https?:\/\//.test(f.sourceUrl.trim())) return { ok: false, error: 'source link must start with http:// or https://' };
	return {
		ok: true,
		body: {
			title: f.title.trim(), caption: f.caption.trim(), note: f.note.trim(),
			tags: cleanTags(list(f.tags)), people: [...new Set(list(f.people))],
			album: f.album.trim(), place: f.place.trim(), favorite: f.favorite,
			author: f.author.trim(), sourceUrl: f.sourceUrl.trim(), manualDate
		}
	};
}
