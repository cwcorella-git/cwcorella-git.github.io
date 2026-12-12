import { marked, Renderer } from 'marked';
import DOMPurify from 'isomorphic-dompurify';
import { applyCustomTags } from '$lib/markdown/shared/custom-tags.mjs';

export interface TocEntry {
	level: 1 | 2 | 3;
	text: string;
	anchor: string;
}

// DOMPurify's anti-DOM-clobbering pass rewrites every id/name to `user-content-*`
// (without it, a heading slugifying to "title" or "forms" has its id DROPPED, and
// the TOC jump for it silently does nothing). We emit that prefix ourselves so the
// id survives sanitising unchanged, and because slugify is the single source for
// both extractToc's anchor and the heading renderer's id, the two still agree.
const ID_PREFIX = 'user-content-';

function slugify(text: string): string {
	const base = text
		.toLowerCase()
		.replace(/[^\w\s-]/g, '')
		.trim()
		.replace(/[\s_]+/g, '-');
	return base ? ID_PREFIX + base : '';
}

export function extractToc(markdown: string): TocEntry[] {
	const entries: TocEntry[] = [];
	const headingRe = /^(#{1,3})\s+(.+)$/gm;
	let match: RegExpExecArray | null;
	while ((match = headingRe.exec(markdown)) !== null) {
		const level = match[1].length as 1 | 2 | 3;
		const text = match[2].trim();
		const anchor = slugify(text);
		// A heading of only punctuation or non-ASCII script ("***", "—", "Глава")
		// slugifies to ''. A TOC entry for it has nowhere to jump, and a reader
		// building `#${anchor}` from it throws inside an effect, which halts every
		// later update on the page (the library reader's buttons all went dead).
		if (!anchor) continue;
		entries.push({ level, text, anchor });
	}
	return entries;
}

export function renderMarkdown(markdown: string): string {
	const renderer = new Renderer();
	renderer.heading = ({ text, depth }: { text: string; depth: number }) => {
		const anchor = slugify(text);
		// No id="" for a heading extractToc skips; the two must agree.
		return anchor
			? `<h${depth} id="${anchor}">${text}</h${depth}>\n`
			: `<h${depth}>${text}</h${depth}>\n`;
	};
	let html = marked(markdown, { renderer }) as string;
	// <ann>, <sc> and <pb> now come from the shared vocabulary in
	// $lib/markdown/shared/custom-tags.mjs, vendored from library-api, which owns
	// it because convert-book.py is what emits the syntax (phase 5b). This used
	// to be an inline <ann>-only regex here; the behaviour is unchanged and the
	// ordering test below still governs it. Two tags are new to this site.
	html = applyCustomTags(html);
	// Sanitise LAST. Corpus bodies are not trustworthy input and every caller
	// renders this through `{@html}` -- three documents in the library carry a
	// live <script> in their article text. Moving this above the <ann> replace
	// still returns plausible HTML, but strips <ann> as an unknown element and
	// silently kills every hover annotation. The <ann> test below fails if it
	// moves. DOMPurify's defaults keep `class` and `data-*`, so the span survives.
	return DOMPurify.sanitize(html, { SANITIZE_NAMED_PROPS: true });
}
