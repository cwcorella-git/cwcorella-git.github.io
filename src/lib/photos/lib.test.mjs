import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExifDate, dateFromFilename, parseManualDate, resolveDate, mergeSidecar, blankUser, cleanTags, matchesFilter } from './lib.mjs';

const NOW = new Date('2026-11-29T00:00:00Z');

test('exif date: wall clock, offset only when recorded', () => {
	assert.equal(parseExifDate('2019:07:04 15:30:12', null, null, NOW), '2019-07-04T15:30:12');
	assert.equal(parseExifDate('2019:07:04 15:30:12', '+02:00', null, NOW), '2019-07-04T15:30:12+02:00');
	assert.equal(parseExifDate('2019:07:04 15:30:12', '+0200', '45', NOW), '2019-07-04T15:30:12.450+02:00');
});
test('exif date: zeroed, impossible, future, pre-photography are rejected', () => {
	for (const bad of ['0000:00:00 00:00:00', '2019:02:30 10:00:00', '2019:13:01 10:00:00', '2031:01:01 00:00:00', '1700:01:01 00:00:00', '', null, 5])
		assert.equal(parseExifDate(bad, null, null, NOW), null, String(bad));
	assert.equal(parseExifDate('2020:02:29 10:00:00', null, null, NOW), '2020-02-29T10:00:00'); // leap day is real
});
test('filename dates', () => {
	assert.deepEqual(dateFromFilename('IMG_20190704_153012.jpg', NOW), { taken: '2019-07-04T15:30:12', precision: 'exact' });
	assert.deepEqual(dateFromFilename('PXL_20210131_010203456.jpg', NOW)?.precision, 'exact');
	assert.deepEqual(dateFromFilename('2001-09-09.png', NOW), { taken: '2001-09-09', precision: 'day' });
	assert.deepEqual(dateFromFilename('Screenshot_2020-01-02-11-12-13.png', NOW), { taken: '2020-01-02T11:12:13', precision: 'exact' });
	assert.equal(dateFromFilename('scan_0042.jpg', NOW), null);
	assert.equal(dateFromFilename('IMG_20191340_000000.jpg', NOW), null); // month 13
	assert.equal(dateFromFilename('DSC_12345678.jpg', NOW), null);       // not a date
});
test('manual dates keep their honest precision', () => {
	assert.deepEqual(parseManualDate('1998', NOW), { taken: '1998', precision: 'year' });
	assert.deepEqual(parseManualDate('1998-07', NOW), { taken: '1998-07', precision: 'month' });
	assert.deepEqual(parseManualDate('1998-07-04', NOW), { taken: '1998-07-04', precision: 'day' });
	assert.equal(parseManualDate('summer 1998', NOW), null);
	assert.equal(parseManualDate('1998-13', NOW), null);
});
test('precedence: manual > exif > filename > unknown; mtime is the last resort', () => {
	const ex = '2019-07-04T15:30:12', fn = { taken: '2018-03-01', precision: 'day' };
	assert.equal(resolveDate({ manual: { taken: '1990', precision: 'year' }, exifTaken: ex, fileName: fn }).dateSource, 'manual');
	assert.equal(resolveDate({ exifTaken: ex, fileName: fn }).dateSource, 'exif');
	assert.equal(resolveDate({ fileName: fn }).dateSource, 'filename');
	const m = resolveDate({ mtimeMs: Date.parse('2019-08-04T12:00:00Z') });
	assert.deepEqual([m.taken, m.precision, m.dateSource, m.warnings], ['2019-08-04', 'day', 'mtime', []]);
	for (const bad of [0, null, undefined, Date.now() + 30 * 864e5]) assert.deepEqual([resolveDate({ mtimeMs: bad }).taken, resolveDate({ mtimeMs: bad }).dateSource], [null, 'unknown']);
});
test('warnings: date later than mtime, exif vs filename', () => {
	const w = resolveDate({ exifTaken: '2020-01-01T00:00:00', mtimeMs: Date.parse('2010-01-01') }).warnings;
	assert.deepEqual(w, ['date-after-mtime']);
	assert.deepEqual(resolveDate({ exifTaken: '2015-05-05T00:00:00', fileName: { taken: '2016-01-01', precision: 'day' } }).warnings, ['exif-disagrees-with-filename']);
	assert.deepEqual(resolveDate({ exifTaken: '2015-05-05T10:00:00', mtimeMs: Date.parse('2015-05-05T09:00:00') }).warnings, []); // within tolerance
});
test('rejected exif is reported, and the filename date still wins as the fallback', () => {
	const r = resolveDate({ exifTaken: null, exifRaw: 0, fileName: null });
	assert.deepEqual(r.warnings, []);
	const r2 = resolveDate({ exifTaken: null, exifRaw: '0000:00:00 00:00:00', fileName: { taken: '2018-03-01', precision: 'day' } });
	assert.deepEqual([r2.dateSource, r2.warnings], ['filename', ['exif-rejected']]);
});
test('rescan keeps everything the human wrote', () => {
	const old = { user: { ...blankUser(), title: 'Dad at the lake', tags: ['family'], manualDate: { taken: '1998', precision: 'year' } }, auto: { id: 'x' } };
	const merged = mergeSidecar(old, { id: 'y', fresh: true });
	assert.equal(merged.user.title, 'Dad at the lake');
	assert.deepEqual(merged.user.tags, ['family']);
	assert.deepEqual(merged.auto, { id: 'y', fresh: true });
	assert.equal(mergeSidecar(null, { id: 'z' }).user.favorite, false);
});
test('tags: cleaned; tri-state filter with hidden-by-default', () => {
	assert.deepEqual(cleanTags([' Family ', 'family', 'Road  Trip', '']), ['family', 'road trip']);
	const e = (tags) => ({ user: { tags } });
	assert.equal(matchesFilter(e(['a', 'b']), { include: ['a'] }), true);
	assert.equal(matchesFilter(e(['a']), { include: ['a', 'b'] }), false);       // include is AND
	assert.equal(matchesFilter(e(['a', 'x']), { exclude: ['x'] }), false);
	assert.equal(matchesFilter(e(['screenshot']), { hidden: ['screenshot'] }), false);
	assert.equal(matchesFilter(e(['screenshot']), { hidden: ['screenshot'], include: ['screenshot'] }), true); // including reveals
});
