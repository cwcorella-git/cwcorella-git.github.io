import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { applyCustomTags } from './custom-tags.mjs';

// library-api owns the vocabulary; this repo carries a vendored copy. A copy
// nobody checks is the defect class library-api's own CLAUDE.md names: a record
// nothing downstream reads is a record nothing downstream can check. So this
// compares the two files byte for byte, below the vendoring header.
const SOURCE =
	'/home/user/Projects/services/library-api/tools/formatting/markdown-extensions/custom-tags.mjs';
const VENDORED = new URL('./custom-tags.mjs', import.meta.url);

describe('the vendored copy has not drifted', () => {
	// The source repo is not a build dependency -- it is a sibling checkout that
	// CI will not have. Skipping when absent is honest; failing would make the
	// suite depend on a path outside the repo.
	it.skipIf(!existsSync(SOURCE))('matches library-api byte for byte', () => {
		const upstream = readFileSync(SOURCE, 'utf8');
		const local = readFileSync(VENDORED, 'utf8');
		expect(local.endsWith(upstream)).toBe(true);
	});

	it('names its source in the header, so the copy is traceable', () => {
		expect(readFileSync(VENDORED, 'utf8')).toContain('VENDORED from library-api');
	});
});

describe('the shared vocabulary renders', () => {
	it('converts <ann> to an annotation span', () => {
		expect(applyCustomTags('A <ann note="a gloss">word</ann>.')).toBe(
			'A <span class="ann" data-note="a gloss">word</span>.'
		);
	});

	it('escapes a quote in the note rather than breaking out of the attribute', () => {
		const html = applyCustomTags('<ann note="say &quot;no&quot;">x</ann>');
		expect(html).not.toMatch(/data-note="[^"]*"[^>]*"/);
		expect(html).toContain('x');
	});

	it('converts <sc> and <pb>, which are new to this site', () => {
		expect(applyCustomTags('<sc>Caesar</sc>')).toBe('<span class="sc">Caesar</span>');
		expect(applyCustomTags('<pb n="123"/>')).toContain('data-page="123"');
	});

	it('leaves ordinary HTML alone', () => {
		expect(applyCustomTags('<p>plain</p>')).toBe('<p>plain</p>');
	});
});
