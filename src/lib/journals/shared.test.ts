import { describe, expect, it } from 'vitest';
import { findSuperseded, fingerprint, rememberSuperseded, sharedGet, sharedSend } from './shared';

// Same input as library-api tests/test_api_journals.py.
const CASE = 'Content-Type: text/x-zim-wiki\n# My Title\n\n<p>Héllo, **World**&nbsp;— 2nd_draft!</p>\n';

describe('fingerprint', () => {
	it('ignores formatting', async () => {
		expect(await fingerprint(CASE)).toBe(await fingerprint('héllo world 2nd draft'));
		expect(await fingerprint('  \n# only a title\n')).toBe('');
	});
	it('keeps a heading that is not first', async () => {
		expect(await fingerprint('a\n# b')).toBe(await fingerprint('a b'));
	});
});

describe('findSuperseded', () => {
	const store = () => {
		const m = new Map<string, string>();
		return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
	};

	it('reports only exact matches, and never an unreadable entry', async () => {
		const vg = new Set([await fingerprint('same words')]);
		const texts: Record<string, string> = { a: '**Same** words', b: 'other words' };
		const out = await findSuperseded(['a', 'b', 'gone'], vg, async (s) => {
			if (!texts[s]) throw new Error('404');
			return { iv: '1', text: async () => texts[s] };
		}, store());
		expect([...out]).toEqual(['a']);
	});

	it('compares again when the file changes', async () => {
		const vg = new Set([await fingerprint('old')]);
		const s = store();
		const run = (iv: string, text: string) =>
			findSuperseded(['a'], vg, async () => ({ iv, text: async () => text }), s);
		expect((await run('1', 'old')).size).toBe(1);
		expect((await run('2', 'edited')).size).toBe(0);
	});
});

describe('sharedGet', () => {
	it('says what is wrong', async () => {
		const status = (n: number) => (async () => new Response('{}', { status: n })) as typeof fetch;
		await expect(sharedGet('/journals', 't', '', status(401))).rejects.toThrow('refused');
		await expect(sharedGet('/journals', 't', '', status(404))).rejects.toThrow('not switched on');
		const down = (async () => { throw new TypeError(); }) as typeof fetch;
		await expect(sharedGet('/journals', 't', '', down)).rejects.toThrow('unreachable');
	});
});

describe('writing', () => {
	it('sends the body and explains a conflict', async () => {
		let seen: RequestInit = {};
		const f = (async (_u: string, init: RequestInit) => {
			seen = init;
			return new Response('{}', { status: 409 });
		}) as unknown as typeof fetch;
		await expect(sharedSend('PUT', '/journals/1', { content: 'x' }, 't', '', f)).rejects.toThrow('changed on VG');
		expect(seen.body).toBe('{"content":"x"}');
	});

	it('keeps a copy hidden once found', () => {
		const m = new Map<string, string>();
		const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
		rememberSuperseded(new Set(['a']), s);
		expect([...rememberSuperseded(new Set(), s)]).toEqual(['a']);
	});
});
