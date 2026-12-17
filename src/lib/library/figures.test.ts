import { describe, it, expect, vi } from 'vitest';
import { figureRefFor, figureImages, resolveFigures } from './figures';

const DOC = { source: 'books', slug: 'a-slug' };

/** A stand-in <img>. The test environment is `node`, so there is no DOM. */
function img(src: string | null) {
	return {
		getAttribute: (k: string) => (k === 'src' ? src : null),
		dataset: {} as Record<string, string>,
		src: src ?? '',
		alt: ''
	} as unknown as HTMLImageElement;
}

function root(imgs: HTMLImageElement[]) {
	return { querySelectorAll: () => imgs } as unknown as ParentNode;
}

describe('figureRefFor', () => {
	it('accepts the bare filename every body written before 2026-12-16 carries', () => {
		expect(figureRefFor('fig_1.jpeg', DOC)).toEqual({
			source: 'books',
			slug: 'a-slug',
			name: 'fig_1.jpeg'
		});
	});

	it('accepts the absolute ref both ingests write now', () => {
		expect(figureRefFor('/assets/books/a-slug/fig_1.jpeg', DOC)).toEqual({
			source: 'books',
			slug: 'a-slug',
			name: 'fig_1.jpeg'
		});
	});

	it('refuses an /assets/ path naming another document', () => {
		// A body is other people's text. A ref in it must not be able to spend
		// the operator's token on an arbitrary document's figures.
		expect(figureRefFor('/assets/books/some-other-book/fig_1.jpeg', DOC)).toBeNull();
		expect(figureRefFor('/assets/user/a-slug/fig_1.jpeg', DOC)).toBeNull();
	});

	it('leaves anything with a scheme alone', () => {
		for (const src of [
			'https://example.com/x.png',
			'http://example.com/x.png',
			'data:image/png;base64,AAAA',
			'blob:https://cwcorella.com/abc'
		]) {
			expect(figureRefFor(src, DOC)).toBeNull();
		}
	});

	it('refuses traversal and nested relative paths', () => {
		expect(figureRefFor('../../etc/x.png', DOC)).toBeNull();
		expect(figureRefFor('/assets/books/a-slug/../x.png', DOC)).toBeNull();
		expect(figureRefFor('sub/dir/x.png', DOC)).toBeNull();
	});

	it('applies the same name rule the API does', () => {
		// backend/api/app.py refuses a name leading with a dot or an underscore,
		// which is why ingest_books.py drops the leading `_` marker writes.
		expect(figureRefFor('_page_3_Figure_1.jpeg', DOC)).toBeNull();
		expect(figureRefFor('.hidden.png', DOC)).toBeNull();
		// ...and only image extensions it will actually serve.
		expect(figureRefFor('notes.txt', DOC)).toBeNull();
		expect(figureRefFor('x.svg', DOC)).toBeNull(); // SVG can carry script
	});

	it('is empty-safe', () => {
		expect(figureRefFor('', DOC)).toBeNull();
	});
});

describe('figureImages', () => {
	it('reads the attribute, not the resolved property', () => {
		// `.src` is resolved against the page URL by the browser, so a bare name
		// would arrive as a full cwcorella URL and be mistaken for a foreign
		// image. Reading the attribute is what keeps the legacy bodies working.
		const el = {
			getAttribute: (k: string) => (k === 'src' ? 'fig_1.jpeg' : null),
			src: 'https://cwcorella.com/library/fig_1.jpeg',
			dataset: {} as Record<string, string>,
			alt: ''
		} as unknown as HTMLImageElement;
		expect(figureImages(root([el]), DOC)).toHaveLength(1);
	});

	it('picks out only the figures of this document', () => {
		const imgs = [img('fig_1.jpeg'), img('https://example.com/x.png'), img(null)];
		const found = figureImages(root(imgs), DOC);
		expect(found.map((f) => f.ref.name)).toEqual(['fig_1.jpeg']);
	});
});

describe('resolveFigures', () => {
	it('swaps each figure for a blob URL from the authenticated fetch', async () => {
		const el = img('fig_1.jpeg');
		const blob = { size: 3 } as Blob;
		const fetchAsset = vi.fn().mockResolvedValue(blob);
		resolveFigures(root([el]), DOC, {
			fetchAsset,
			createObjectURL: () => 'blob:one',
			revokeObjectURL: () => {}
		});
		await vi.waitFor(() => expect(el.src).toBe('blob:one'));
		expect(fetchAsset).toHaveBeenCalledWith({
			source: 'books',
			slug: 'a-slug',
			name: 'fig_1.jpeg'
		});
	});

	it('revokes every URL it created when the document closes', async () => {
		// Not hygiene: a blob URL pins its blob until revoked, and this reader
		// opens document after document without a page load.
		const els = [img('a.png'), img('b.png')];
		const revoked: string[] = [];
		let n = 0;
		const teardown = resolveFigures(root(els), DOC, {
			fetchAsset: () => Promise.resolve({} as Blob),
			createObjectURL: () => 'blob:' + ++n,
			revokeObjectURL: (u) => revoked.push(u)
		});
		await vi.waitFor(() => expect(els[1].src).toBe('blob:2'));
		teardown();
		expect(revoked.sort()).toEqual(['blob:1', 'blob:2']);
	});

	it('does not touch an element after teardown', async () => {
		const el = img('fig_1.jpeg');
		let release: (b: Blob) => void = () => {};
		const teardown = resolveFigures(root([el]), DOC, {
			fetchAsset: () => new Promise<Blob>((res) => (release = res)),
			createObjectURL: () => 'blob:late',
			revokeObjectURL: () => {}
		});
		teardown();
		release({} as Blob);
		await Promise.resolve();
		expect(el.src).toBe('fig_1.jpeg');
	});

	it('marks a figure it could not fetch rather than hiding it', async () => {
		// A figure silently missing is the exact failure that survived three
		// sessions on id 108615.
		const el = img('fig_1.jpeg');
		const onError = vi.fn();
		resolveFigures(root([el]), DOC, {
			fetchAsset: () => Promise.reject(new Error('401')),
			createObjectURL: () => 'blob:x',
			revokeObjectURL: () => {},
			onError
		});
		await vi.waitFor(() => expect(el.dataset.figureError).toBe('1'));
		expect(el.alt).toContain('fig_1.jpeg');
		expect(onError).toHaveBeenCalledTimes(1);
	});

	it('records what the body asked for on every figure it handles', async () => {
		const el = img('/assets/books/a-slug/fig_1.jpeg');
		resolveFigures(root([el]), DOC, {
			fetchAsset: () => Promise.resolve({} as Blob),
			createObjectURL: () => 'blob:1',
			revokeObjectURL: () => {}
		});
		expect(el.dataset.figure).toBe('fig_1.jpeg');
	});
});
