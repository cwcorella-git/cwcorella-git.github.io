// /photos and /memes are one module with two configurations. These tests are the tripwire: if someone forks the
// page or lets a collection's name leak into shared code, the two tabs stop moving together and this goes red.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { COLLECTIONS } from './collections';

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');
const nav = JSON.parse(read('src/lib/content/nav.json')) as { id: string; href: string; audience: string; adminLocked?: boolean }[];

describe('photos and memes stay in parity', () => {
	it('every collection has a route that is the shared page and nothing else', () => {
		const shape = (c: (typeof COLLECTIONS)[number]) =>
			read(`src/routes/${c.id}/+page.svelte`).replaceAll(c.id.toUpperCase(), 'COLL').replace(/(meme|avatar|music)State/g, 'photoState');
		const [first, ...rest] = COLLECTIONS.map(shape);
		for (const r of rest) expect(r).toBe(first);
		expect(first).toContain('MediaBrowser');
		expect(first.split('\n').length).toBeLessThan(15); // a thin wrapper; page logic belongs in MediaBrowser
	});
	it('every collection is in the nav, admin-only, with its own route and API prefix', () => {
		for (const c of COLLECTIONS) {
			const item = nav.find((n) => n.id === c.id);
			expect(item, `${c.id} in nav.json`).toBeTruthy();
			expect(item).toMatchObject({ href: '/' + c.id, audience: 'admin', adminLocked: true });
			expect(c.api).toBe('/' + c.id);
			expect(c.repoDir).toBe(`static/docs/private/${c.id}`);
			expect(c.dir).toBe(`/docs/private/${c.id}`);
		}
	});
	it('the shared page, lightbox, uploader and thumb never name a collection', () => {
		for (const f of ['MediaBrowser', 'PhotoLightbox', 'PhotoUploader', 'PhotoThumb']) {
			const code = read(`src/lib/components/${f}.svelte`).replace(/<style[\s\S]*<\/style>/, '');
			expect(code, f).not.toMatch(/['"`]\/(photos|memes|avatars|music)\b/);
			expect(code, f).not.toMatch(/\b(memeState|avatarState|musicState|MEMES|AVATARS|MUSIC|PHOTOS)\b/);
		}
	});
	it('only collections.ts and the state module know the collection list', () => {
		const lib = readdirSync(new URL('../photos/', import.meta.url)).filter((f) => /\.(ts|mjs)$/.test(f) && !/test|collections|photoState/.test(f));
		for (const f of lib) expect(read(`src/lib/photos/${f}`), f).not.toMatch(/\bMEMES\b|\bAVATARS\b|\bMUSIC\b|'memes'|'avatars'|'music'/);
	});
});
