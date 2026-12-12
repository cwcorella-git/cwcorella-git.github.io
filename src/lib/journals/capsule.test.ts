import { describe, expect, it } from 'vitest';
import { generateKeys, importPrivate, importPublic, open, seal } from './capsule';
import { scanForSecrets } from './secretScan';

describe('capsule', () => {
	it('opens with the private key only', async () => {
		const a = await generateKeys();
		const b = await generateKeys();
		const value = { content: 'héllo '.repeat(500) };
		const sealed = await seal(await importPublic(a.spki), value);
		expect(new TextDecoder().decode(sealed)).not.toContain('héllo');
		expect(sealed.length).toBeLessThan(1000); // compressed
		expect(await open(await importPrivate(a.pkcs8), sealed)).toEqual(value);
		await expect(open(await importPrivate(b.pkcs8), sealed)).rejects.toThrow();
		sealed[sealed.length - 1] ^= 1;
		await expect(open(await importPrivate(a.pkcs8), sealed)).rejects.toThrow();
	}, 30000);
});

describe('scanForSecrets', () => {
	// Built at run time so the repo never holds a token-shaped string.
	const fake = (prefix: string) => prefix + 'a1B2'.repeat(10);

	it('holds things that look like credentials', () => {
		for (const text of [
			fake('ghp_'), fake('sk-'), fake('AKIA'.slice(0, 0) + 'hf_'),
			'DATABASE_URL=postgresql://admin:' + 'hunter22@db:5432/x',
			'PASSWORD=' + 'correct9horse',
			'my password is ' + 'tr0ub4dor',
			'-----BEGIN OPENSSH ' + 'PRIVATE KEY-----'
		]) expect(scanForSecrets(text), text).not.toEqual([]);
	});

	it('leaves ordinary writing alone', () => {
		for (const text of [
			'The secret: nobody knows what the token means.',
			'password = <your password here>',
			'token: process.env.API_TOKEN_1',
			'https://example.com/a:b and chapter 3, 1998-2004'
		]) expect(scanForSecrets(text), text).toEqual([]);
	});
});
