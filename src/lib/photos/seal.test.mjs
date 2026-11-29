import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSealer } from './seal.mjs';

const RAW = 'ab'.repeat(32);
const bytes = crypto.getRandomValues(new Uint8Array(5000));

for (const [mode, secret] of [['passphrase', 'correct horse battery'], ['rawkey', RAW]]) {
	test(`${mode}: blob round-trips`, async () => {
		const s = await makeSealer(secret, mode);
		const blob = await s.seal(bytes);
		assert.deepEqual(await s.open(blob), bytes);
		assert.notDeepEqual(blob.slice(33, 100), bytes.slice(0, 67)); // actually encrypted
	});
	test(`${mode}: a second sealer (a later run) opens an earlier run's blob`, async () => {
		const blob = await (await makeSealer(secret, mode)).seal(bytes);
		assert.deepEqual(await (await makeSealer(secret, mode)).open(blob), bytes);
	});
	test(`${mode}: any flipped byte is rejected`, async () => {
		const s = await makeSealer(secret, mode);
		const blob = await s.seal(bytes);
		for (const i of [0, 4, 6, 25, 40, blob.length - 1]) {
			const bad = blob.slice(); bad[i] ^= 1;
			await assert.rejects(() => s.open(bad), undefined, `byte ${i}`);
		}
	});
	test(`${mode}: IVs are never reused`, async () => {
		const s = await makeSealer(secret, mode);
		const ivs = new Set();
		for (let i = 0; i < 200; i++) ivs.add(Buffer.from((await s.seal(bytes.slice(0, 8))).slice(21, 33)).toString('hex'));
		assert.equal(ivs.size, 200);
	});
}
test('wrong key fails', async () => {
	const blob = await (await makeSealer('one', 'passphrase')).seal(bytes);
	await assert.rejects(() => (makeSealer('two', 'passphrase')).then((s) => s.open(blob)));
});
test('bad raw key and non-blobs are refused', async () => {
	await assert.rejects(() => makeSealer('short', 'rawkey'));
	const s = await makeSealer('x', 'passphrase');
	await assert.rejects(() => s.open(new Uint8Array(100)), /not a CWP1 blob/);
});
test('index docs round-trip, empty salt means rawkey', async () => {
	const p = await makeSealer('pw', 'passphrase'), r = await makeSealer(RAW, 'rawkey');
	assert.equal(await p.openDoc(await p.sealDoc('héllo ✓')), 'héllo ✓');
	const d = await r.sealDoc('[1]');
	assert.equal(d.salt, '');
	assert.equal(await r.openDoc(d), '[1]');
});
