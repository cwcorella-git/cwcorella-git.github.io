/**
 * Figures in a library document body.
 *
 * A body references its figures by name -- `![](fig_1.jpeg)` in every body
 * ingested before 2026-12-16, `![](/assets/books/<slug>/fig_1.jpeg)` in every
 * one after. The API serves them at `GET /assets/{source}/{slug}/{name}`, on a
 * DIFFERENT ORIGIN from the reader, and behind `require_reader`, which answers
 * 401 to a request carrying no `Authorization: Bearer` header.
 *
 * A browser's `<img>` request carries no such header and cannot be made to.
 * So neither ref works as an `src`, and no rewrite of the string can make one
 * work: the bare name resolves against the reader page's own URL, and the
 * absolute path resolves against the reader's origin rather than the API's.
 * That is why this is a fetch rather than a rewrite -- the image has to be
 * pulled by the same authenticated client that pulled the body, and handed to
 * the `<img>` as a blob URL.
 *
 * Found 2026-12-16, after `id 108615`'s six figures were reported as "copied,
 * served, and invisible" for three sessions running. Two of those sessions
 * answered "the reference is wrong", which was one third of the answer.
 */

/** The three path parts of `GET /assets/{source}/{slug}/{name}`. */
export interface FigureRef {
	source: string;
	slug: string;
	name: string;
}

/**
 * The API's own guard, ported so the reader refuses the same names rather than
 * spending a request to be told 404. From `backend/api/app.py`: a name may not
 * lead with a dot or an underscore, which is why `ingest_books.py` drops the
 * leading `_` marker writes.
 */
const ASSET_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,128}$/;
const ASSET_EXT = /\.(png|jpe?g|gif|webp|avif)$/i;

/**
 * Which asset, if any, this `src` is asking for -- given the document it was
 * found in.
 *
 * Returns null for anything that is not this document's own figure: an
 * absolute URL (an image the body links to elsewhere), a blob or data URL (one
 * this module already resolved), a path traversal, or an `/assets/` path
 * naming some OTHER document. That last one matters: a body is other people's
 * text, and a ref in it must not be able to make the reader fetch an arbitrary
 * document's figures with the operator's token.
 */
export function figureRefFor(src: string, doc: { source: string; slug: string }): FigureRef | null {
	if (!src) return null;
	// Anything with a scheme is not ours: http, https, data, blob.
	if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return null;
	if (src.includes('..')) return null;

	let name = src;
	if (src.startsWith('/')) {
		const m = /^\/assets\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(src);
		if (!m) return null;
		// Only this document's own assets. A body naming another document's
		// slug is not a figure of this one.
		if (m[1] !== doc.source || m[2] !== doc.slug) return null;
		name = m[3];
	} else if (src.includes('/')) {
		// A relative path with a directory in it is not a shape either ingest
		// writes, and resolving it would be guessing.
		return null;
	}

	name = decodeURIComponent(name);
	if (!ASSET_NAME.test(name) || !ASSET_EXT.test(name)) return null;
	return { source: doc.source, slug: doc.slug, name };
}

/** Every `<img>` in `root` that wants one of this document's figures. */
export function figureImages(
	root: ParentNode,
	doc: { source: string; slug: string }
): Array<{ img: HTMLImageElement; ref: FigureRef }> {
	const out: Array<{ img: HTMLImageElement; ref: FigureRef }> = [];
	for (const img of Array.from(root.querySelectorAll('img'))) {
		// getAttribute, not .src: the property is already resolved against the
		// page URL by the browser, so a bare name would arrive here as a full
		// cwcorella URL and look like somebody else's image.
		const ref = figureRefFor(img.getAttribute('src') ?? '', doc);
		if (ref) out.push({ img, ref });
	}
	return out;
}

export interface ResolveFiguresOptions {
	fetchAsset: (ref: FigureRef) => Promise<Blob>;
	createObjectURL?: (blob: Blob) => string;
	revokeObjectURL?: (url: string) => void;
	/** Called once per figure that could not be fetched, for the caller to log. */
	onError?: (ref: FigureRef, error: unknown) => void;
}

/**
 * Swap every figure `<img>` in `root` for a blob URL fetched with the API's
 * credentials. Returns a teardown that revokes every URL this call created.
 *
 * The teardown is not optional hygiene: a blob URL pins its blob in memory
 * until revoked, and this reader opens a new document into the same component
 * without a page load, so leaking one per figure per document read is a leak
 * that only ends when the tab closes.
 *
 * A figure that cannot be fetched is marked, not hidden. `data-figure-error`
 * goes on the element and the `alt` text says so, because a figure silently
 * missing is the exact failure that survived three sessions here.
 */
export function resolveFigures(
	root: ParentNode,
	doc: { source: string; slug: string },
	opts: ResolveFiguresOptions
): () => void {
	const create = opts.createObjectURL ?? ((b: Blob) => URL.createObjectURL(b));
	const revoke = opts.revokeObjectURL ?? ((u: string) => URL.revokeObjectURL(u));
	const urls: string[] = [];
	let cancelled = false;

	for (const { img, ref } of figureImages(root, doc)) {
		// Remember what the body asked for, so a later pass can tell a resolved
		// figure from one that was always a blob, and so the failure message
		// can name the file.
		img.dataset.figure = ref.name;
		opts
			.fetchAsset(ref)
			.then((blob) => {
				if (cancelled) return;
				const url = create(blob);
				urls.push(url);
				img.src = url;
			})
			.catch((error) => {
				if (cancelled) return;
				img.dataset.figureError = '1';
				img.alt = img.alt || `figure not available: ${ref.name}`;
				opts.onError?.(ref, error);
			});
	}

	return () => {
		cancelled = true;
		for (const url of urls) revoke(url);
		urls.length = 0;
	};
}
