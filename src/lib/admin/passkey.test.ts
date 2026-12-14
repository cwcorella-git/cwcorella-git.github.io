import { describe, it, expect } from 'vitest';
import { seal, open, upsert, parseEntries, serialize, type Secrets } from './passkey';

const secrets: Secrets = { key: 'k é', mode: 'passphrase', pat: 'p', libraryToken: 't' };
const prf = new Uint8Array(32).fill(7);

describe('passkey sealing', () => {
	it('round-trips, and the file holds none of the secrets', async () => {
		const sealed = await seal(prf, secrets);
		expect(JSON.stringify(sealed)).not.toContain('passphrase');
		expect(await open(prf, sealed)).toEqual(secrets);
	});
	it('refuses another passkey secret', async () => {
		const sealed = await seal(prf, secrets);
		await expect(open(new Uint8Array(32).fill(8), sealed)).rejects.toThrow();
	});
	it('replaces the entry for the same credential', () => {
		const e = { id: 'a', rp: 'x', created: '1', iv: 'i', ct: 'c' };
		const all = upsert(upsert([e], { ...e, id: 'b' }), { ...e, created: '2' });
		expect(all.map((x) => [x.id, x.created])).toEqual([['b', '1'], ['a', '2']]);
		expect(parseEntries(serialize(all))).toEqual(all);
		expect(parseEntries(null)).toEqual([]);
	});
});
