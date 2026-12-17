import { groupAlbums } from './photosLogic';
import { describe, it, expect } from 'vitest';
import { containerToEntry, acceptFiles, payloadFromForm, formFromEntry, type RawPhoto, retagBody, type RawPhoto } from './containerLogic';

const raw = (over: Partial<RawPhoto> = {}): RawPhoto => ({
	id: 'abc', sha256: 'abc'.repeat(21) + 'a', name: 'IMG_1.jpg', bytes: 1234, ext: 'jpg', mtimeMs: Date.parse('2024-01-01'),
	added: '2026-11-29T10:00:00Z', width: 640, height: 480, exif: {}, user: {}, promoted: null, deriveError: null, trashed: false, ...over
});

describe('containerToEntry', () => {
	it('resolves the date client-side: exif beats file name, with offset kept', () => {
		const e = containerToEntry(raw({ name: 'IMG_20180301_101500.jpg', exif: { DateTimeOriginal: '2019:07:04 15:30:12', OffsetTimeOriginal: '+02:00' } }));
		expect([e.taken, e.precision, e.dateSource]).toEqual(['2019-07-04T15:30:12+02:00', 'exact', 'exif']);
	});
	it('falls back to the file name, then to the modified time, then to undated', () => {
		expect(containerToEntry(raw({ name: '2001-09-09.png' })).dateSource).toBe('filename');
		const e = containerToEntry(raw({ name: 'scan_0042.jpg' }));
		expect([e.taken, e.precision, e.dateSource]).toEqual(['2024-01-01', 'day', 'mtime']);
		const u = containerToEntry(raw({ name: 'scan_0042.jpg', mtimeMs: null }));
		expect([u.taken, u.dateSource]).toEqual([null, 'unknown']);
	});
	it('a manual date wins and keeps its precision', () => {
		const e = containerToEntry(raw({ exif: { DateTimeOriginal: '2019:07:04 15:30:12' }, user: { manualDate: { taken: '1998-07', precision: 'month' } } }));
		expect([e.taken, e.precision, e.dateSource]).toEqual(['1998-07', 'month', 'manual']);
	});
	it('zeroed exif is ignored, not shown as a date', () => {
		expect(containerToEntry(raw({ exif: { DateTimeOriginal: '0000:00:00 00:00:00' }, mtimeMs: null })).dateSource).toBe('unknown');
		expect(containerToEntry(raw({ exif: { DateTimeOriginal: '0000:00:00 00:00:00' } })).dateSource).toBe('mtime');
	});
	it('maps gps, camera, tags and promotion state', () => {
		const e = containerToEntry(raw({ exif: { GPSLatitude: 39.5, GPSLongitude: -119.8, Make: 'Canon', Model: 'R' }, user: { tags: ['a'], favorite: true }, promoted: { at: 'x', display: 'D', original: 'O' } }));
		expect(e.gps).toEqual({ lat: 39.5, lon: -119.8 });
		expect(e.camera).toEqual({ make: 'Canon', model: 'R', lens: null });
		expect([e.tags, e.favorite, e.ar, e.source]).toEqual([['a'], true, { display: 'D', original: 'O' }, 'container']);
		expect(containerToEntry(raw({ exif: { GPSLatitude: 0, GPSLongitude: 0 } })).gps).toBeNull();
		expect(containerToEntry(raw()).ar).toBeNull();
	});
	it('tolerates a sparse record', () => {
		const e = containerToEntry(raw({ user: undefined as never, exif: undefined as never }));
		expect([e.title, e.tags, e.gps, e.camera]).toEqual(['', [], null, null]);
	});
});

describe('acceptFiles', () => {
	it('keeps photos, reports the rest, silently skips hidden files', () => {
		const r = acceptFiles([
			{ name: 'a.JPG', size: 5 }, { name: 'b.heic', size: 5 }, { name: 'notes.txt', size: 5 },
			{ name: 'empty.jpg', size: 0 }, { name: 'huge.jpg', size: 401 * 1024 * 1024 }, { name: '.DS_Store', size: 5 }, { name: 'noext', size: 5 }
		]);
		expect(r.ok.map((f) => f.name)).toEqual(['a.JPG', 'b.heic']);
		expect(r.rejected.map((f) => f.name)).toEqual(['notes.txt', 'empty.jpg', 'huge.jpg', 'noext']);
	});
});

describe('edit form', () => {
	const e = containerToEntry(raw({ user: { title: 'T', tags: ['x', 'y'], people: ['Dad'], manualDate: { taken: '1998', precision: 'year' } } }));
	it('round-trips', () => {
		const f = formFromEntry(e, { taken: '1998' });
		expect(f.tags).toBe('x, y');
		const p = payloadFromForm(f);
		expect(p.ok && p.body).toMatchObject({ title: 'T', tags: ['x', 'y'], people: ['Dad'], manualDate: { taken: '1998', precision: 'year' } });
	});
	it('cleans tags and people, and an empty date clears the manual date', () => {
		const p = payloadFromForm({ ...formFromEntry(e, null), tags: ' Lake, lake , Road  Trip,', people: 'Dad, Dad, Mom', date: '' });
		expect(p.ok && p.body.tags).toEqual(['lake', 'road trip']);
		expect(p.ok && p.body.people).toEqual(['Dad', 'Mom']);
		expect(p.ok && p.body.manualDate).toBeNull();
	});
	it('rejects an unparseable date and a non-http source link, with a message', () => {
		const bad = payloadFromForm({ ...formFromEntry(e, null), date: 'summer 1998' });
		expect(!bad.ok && bad.error).toMatch(/date/);
		const bad2 = payloadFromForm({ ...formFromEntry(e, null), sourceUrl: 'javascript:alert(1)' });
		expect(!bad2.ok && bad2.error).toMatch(/source/);
	});
});

describe('bulk retag', () => {
	const r = { id: 'a', user: { title: 'Lake', manualDate: { taken: '1998', precision: 'year' } } } as unknown as RawPhoto;
	it('changes only the tags', () => {
		expect(retagBody(r, ['lake'], [' Selfie '], [])).toEqual({ ...r.user, tags: ['lake', 'selfie'] });
		expect(retagBody(r, ['lake', 'selfie'], [], ['SELFIE'])?.tags).toEqual(['lake']);
	});
	it('is null when nothing would change', () => {
		expect(retagBody(r, ['lake'], ['Lake'], ['selfie'])).toBeNull();
	});
});

describe('video files', () => {
	it('are accepted in picture containers up to 4 GB, and not as music', () => {
		const big = { name: 'IMG_0088.MOV', size: 1.2e9 };
		expect(acceptFiles([big, { name: 'PXL_1.MP', size: 3e6 }]).ok).toHaveLength(2);
		expect(acceptFiles([{ name: 'a.mp4', size: 5 * 1024 ** 3 }]).rejected[0].reason).toBe('over 4 GB');
		expect(acceptFiles([big], 'audio').ok).toHaveLength(0);
	});
});

describe('a video with no date of its own', () => {
	it('ignores the QuickTime zero date and uses the file name', () => {
		const e = containerToEntry({ id: 'v', sha256: 'v', name: 'PXL_20250212_013127039.mp4', bytes: 1, ext: 'mp4', mtimeMs: Date.parse('2025-07-30'),
			added: '2026-12-14', width: null, height: null, exif: { CreateDate: '1904:01:01 00:00:00+00:00' }, user: {}, promoted: null, deriveError: null, trashed: false });
		expect([e.taken?.slice(0, 10), e.dateSource]).toEqual(['2025-02-12', 'filename']);
	});
});

describe('groupAlbums', () => {
	const t = (id: string, exif: Record<string, unknown>) =>
		containerToEntry({ id, sha256: id, name: `${id}.mp3`, bytes: 1, ext: 'mp3', mtimeMs: null, added: '2026-12-17', width: null, height: null, exif, user: {}, promoted: null, deriveError: null, trashed: false });
	it('orders by artist, album, disc and track, blanks last', () => {
		const g = groupAlbums([
			t('a', { Artist: 'B', Album: 'x', Track: '10/12' }),
			t('b', { Artist: 'B', Album: 'x', TrackNumber: 2 }),
			t('c', { Artist: 'B', Album: 'x', Track: 1, PartOfSet: '2/2' }),
			t('d', {}),
			t('e', { Artist: 'guest', AlbumArtist: 'A', Album: 'y' })
		]);
		expect(g.map((s) => s.label)).toEqual(['A', 'B', 'unknown artist']);
		expect(g[1].months[0].items.map((e) => e.id)).toEqual(['b', 'a', 'c']);
		expect(g[1].count).toBe(3);
	});
});
