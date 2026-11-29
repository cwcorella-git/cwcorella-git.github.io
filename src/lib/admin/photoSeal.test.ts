// The photo capsule's index shards must open with the site's own crypto (what the /photos page will use).
import { describe, it, expect } from 'vitest';
import { decryptDoc, importRawKey, decryptDocWithKey } from './crypto';
// @ts-ignore -- plain ESM script shared with the local tool, no types
import { makeSealer } from '../../../scripts/photos/seal.mjs';

describe('photo index shard format', () => {
	it('passphrase shard is opened by decryptDoc', async () => {
		const s = await makeSealer('test passphrase', 'passphrase');
		const enc = await s.sealDoc(JSON.stringify([{ id: 'x', title: 'ü' }]));
		expect(JSON.parse(await decryptDoc(enc, 'test passphrase'))[0].title).toBe('ü');
	});
	it('rawkey shard is opened by decryptDocWithKey', async () => {
		const raw = '0f'.repeat(32);
		const s = await makeSealer(raw, 'rawkey');
		const enc = await s.sealDoc('hello');
		const key = await importRawKey(raw);
		expect(enc.salt).toBe('');
		expect(await decryptDocWithKey(enc, key!)).toBe('hello');
	});
});
