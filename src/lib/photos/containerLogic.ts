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
/** Track and disc tags come as 3, "3" or "3/12". */
const position = (...vs: unknown[]): number | null => {
	for (const v of vs) {
		const n = parseInt(String(v ?? ''), 10);
		if (n > 0) return n;
	}
	return null;
};

export function containerToEntry(r: RawPhoto): PhotoEntry {
	const u = r.user ?? {};
	const x = r.exif ?? {};
	const exifRaw = x.DateTimeOriginal ?? x.CreateDate ?? null;
	// `undated` says the file's dates are wrong for this picture (a later copy): ignore them all, keep the file as it is
	const d = u.tags?.includes(UNDATED_TAG)
		? { taken: null, precision: null, dateSource: 'unknown' as const }
		: resolveDate({
			manual: (u.manualDate as never) ?? null,
			exifTaken: parseExifDate(exifRaw, x.OffsetTimeOriginal ?? x.OffsetTime, x.SubSecTimeOriginal),
			exifRaw,
			fileName: dateFromFilename(r.name),
			mtimeMs: r.mtimeMs
		});
	const lat = num(x.GPSLatitude), lon = num(x.GPSLongitude);
	const camera = x.Make || x.Model || x.LensModel
		? { make: str(x.Make) || null, model: str(x.Model) || null, lens: str(x.LensModel) || null } : null;
	// Sound: the file's own tags are the starting point; anything the operator typed wins.
	const audio = str(x.Artist) || str(x.Album) || str(x.Title) || num(x.Duration) !== null || str(x.Genre);
	const tagTitle = str(x.Title), tagArtist = str(x.Artist), tagAlbum = str(x.Album), tagGenre = str(x.Genre).toLowerCase();
	const dur = num(x.Duration);
	const trackNo = position(x.Track, x.TrackNumber), discNo = position(x.DiscNumber, x.PartOfSet);
	const albumArtist = str(x.AlbumArtist) || str(x.Albumartist) || str(x.Band);
	return {
		v: 1, id: r.id,
		taken: d.taken, precision: d.precision, dateSource: d.dateSource,
		title: str(u.title) || tagTitle, caption: str(u.caption), note: str(u.note),
		tags: u.tags ?? (audio && tagGenre ? [tagGenre] : []), people: u.people ?? (tagArtist ? [tagArtist] : []), album: str(u.album) || tagAlbum, place: str(u.place),
		favorite: !!u.favorite, author: str(u.author), sourceUrl: str(u.sourceUrl),
		gps: lat !== null && lon !== null && !(lat === 0 && lon === 0) ? { lat, lon } : null,
		camera,
		orig: { name: r.name, bytes: r.bytes, width: r.width, height: r.height, sha256: r.sha256 },
		ar: r.promoted ? { display: r.promoted.display, original: r.promoted.original } : null,
		...(dur !== null ? { durationSec: dur } : {}),
		...(trackNo !== null ? { trackNo } : {}),
		...(discNo !== null ? { discNo } : {}),
		...(albumArtist ? { albumArtist } : {}),
		added: r.added.slice(0, 10),
		source: 'container'
	};
}

export const UNDATED_TAG = 'undated';

/** Every date a file carries, whichever one is in use. */
export function dateFacts(r: RawPhoto): { label: string; value: string }[] {
	const x = r.exif ?? {};
	const out: { label: string; value: string }[] = [];
	const add = (label: string, value: string | null | undefined) => { if (value) out.push({ label, value }); };
	const stamp = (s: string) => s.slice(0, 16).replace('T', ' ');
	const exif = x.DateTimeOriginal ?? x.CreateDate;
	const parsed = parseExifDate(exif, x.OffsetTimeOriginal ?? x.OffsetTime, x.SubSecTimeOriginal);
	add('camera', parsed ? stamp(parsed) : typeof exif === 'string' ? `${exif} (not a usable date)` : null);
	const named = dateFromFilename(r.name);
	add('file name', named ? stamp(named.taken) : null);
	add('file modified', r.mtimeMs ? stamp(new Date(r.mtimeMs).toISOString()) + ' UTC' : null);
	add('added here', r.added.slice(0, 10));
	return out;
}

// ── drops ──
export const MAX_UPLOAD_BYTES = 400 * 1024 * 1024; // keep equal to MAX_BYTES in library-api photos.py
const EXT = new Set(['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'tif', 'tiff', 'gif', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'orf', 'rw2']);
// keep equal to VIDEO_EXT / MAX_VIDEO_BYTES in library-api photos.py. `.mp` is the Pixel motion-photo clip.
const VIDEO_EXT = new Set(['mp4', 'mov', 'm4v', 'mp', '3gp', 'webm', 'mkv', 'avi', 'wmv']);
export const MAX_VIDEO_BYTES = 4 * 1024 ** 3;
const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');
export const isVideoName = (name: string): boolean => VIDEO_EXT.has(extOf(name));
export const ACCEPT = [...EXT, ...VIDEO_EXT].map((e) => '.' + e).join(',') + ',image/*,video/*';
const AUDIO_EXT = new Set(['mp3', 'm4a', 'aac', 'ogg', 'opus', 'flac', 'wav']); // keep equal to AUDIO_EXT in library-api photos.py
export const ACCEPT_AUDIO = [...AUDIO_EXT].map((e) => '.' + e).join(',') + ',audio/*';
export const acceptFor = (kind: 'image' | 'audio'): string => (kind === 'audio' ? ACCEPT_AUDIO : ACCEPT);

export function rejectReason(f: { name: string; size: number }, kind: 'image' | 'audio' = 'image'): string | null {
	const e = extOf(f.name);
	const video = kind === 'image' && VIDEO_EXT.has(e);
	if (!video && !(kind === 'audio' ? AUDIO_EXT : EXT).has(e)) return kind === 'audio' ? 'not a supported audio type' : 'not a supported photo or video type';
	if (f.size === 0) return 'empty file';
	if (video) return f.size > MAX_VIDEO_BYTES ? 'over 4 GB' : null;
	if (f.size > MAX_UPLOAD_BYTES) return 'over 400 MB';
	return null;
}

/** Split a drop into files worth uploading and files to report, skipping hidden files like .DS_Store. */
export function acceptFiles<T extends { name: string; size: number }>(files: T[], kind: 'image' | 'audio' = 'image'): { ok: T[]; rejected: { name: string; reason: string }[] } {
	const ok: T[] = [], rejected: { name: string; reason: string }[] = [];
	for (const f of files) {
		if (f.name.startsWith('.')) continue;
		const why = rejectReason(f, kind);
		if (why) rejected.push({ name: f.name, reason: why }); else ok.push(f);
	}
	return { ok, rejected };
}

// ── bulk tagging ──
/**
 * The PUT body that adds and removes tags on one record and leaves every other typed field as it was (the server
 * replaces the whole record). Null when the tags would not change. `current` is what the page shows as its tags.
 */
export function retagBody(r: RawPhoto, current: string[], add: string[], remove: string[]): EditableUser | null {
	const drop = new Set(cleanTags(remove));
	const before = cleanTags(current);
	const tags = cleanTags([...before, ...add]).filter((t: string) => !drop.has(t));
	if (tags.join('\n') === before.join('\n')) return null;
	// the server fills every field left out with its empty default, which is what an unset field already is
	return { ...r.user, tags } as EditableUser;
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
