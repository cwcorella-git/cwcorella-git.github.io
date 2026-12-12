/**
 * The snapshot's file format, used by the browser and by scripts/snapshot-journals.mjs.
 * The workstation holds only the public key, so it can write these and never read them.
 *
 *   "CWJ1" | u16 wrapped-key length | RSA-OAEP(AES key) | 12-byte IV | AES-256-GCM(gzip(JSON))
 *
 * The private key sits in docs/private/vg/private.enc, encrypted with the content key.
 * Node runs this file directly, so it must stay plain erasable TypeScript.
 */

const MAGIC = [0x43, 0x57, 0x4a, 0x31]; // CWJ1
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };

export const VG_DIR = 'static/docs/private/vg';
export const VG_URL = '/docs/private/vg';

const toB64 = (b: ArrayBuffer) => {
	let s = '';
	for (const x of new Uint8Array(b)) s += String.fromCharCode(x);
	return btoa(s);
};
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function generateKeys(): Promise<{ spki: string; pkcs8: string }> {
	const pair = (await crypto.subtle.generateKey(
		{ ...RSA, modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]) },
		true,
		['encrypt', 'decrypt']
	)) as CryptoKeyPair;
	return {
		spki: toB64(await crypto.subtle.exportKey('spki', pair.publicKey)),
		pkcs8: toB64(await crypto.subtle.exportKey('pkcs8', pair.privateKey))
	};
}

export const importPublic = (spki: string) =>
	crypto.subtle.importKey('spki', fromB64(spki), RSA, false, ['encrypt']);
export const importPrivate = (pkcs8: string) =>
	crypto.subtle.importKey('pkcs8', fromB64(pkcs8), RSA, false, ['decrypt']);

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
	const out = new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream));
	return new Uint8Array(await out.arrayBuffer());
}

export async function seal(publicKey: CryptoKey, value: unknown): Promise<Uint8Array> {
	const plain = await pipe(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('gzip'));
	const aes = (await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])) as CryptoKey;
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, plain));
	const wrapped = new Uint8Array(
		await crypto.subtle.encrypt(RSA, publicKey, await crypto.subtle.exportKey('raw', aes))
	);
	const out = new Uint8Array(6 + wrapped.length + 12 + ct.length);
	out.set(MAGIC);
	out[4] = wrapped.length >> 8;
	out[5] = wrapped.length & 0xff;
	out.set(wrapped, 6);
	out.set(iv, 6 + wrapped.length);
	out.set(ct, 18 + wrapped.length);
	return out;
}

export async function open<T>(privateKey: CryptoKey, bytes: Uint8Array): Promise<T> {
	if (MAGIC.some((m, i) => bytes[i] !== m)) throw new Error('not a journal snapshot file');
	const n = (bytes[4] << 8) | bytes[5];
	const raw = await crypto.subtle.decrypt(RSA, privateKey, bytes.slice(6, 6 + n));
	const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
	const plain = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: bytes.slice(6 + n, 18 + n) }, aes, bytes.slice(18 + n)
	);
	const json = await pipe(new Uint8Array(plain), new DecompressionStream('gzip'));
	return JSON.parse(new TextDecoder().decode(json)) as T;
}

export interface SnapshotEntry {
	/** Set when the secret scan flagged a note the operator chose to include. */
	reasons?: string[];
	id: number;
	file: string;
	title: string;
	category_id: string | null;
	created_at: string;
	updated_at: string;
}
export interface HeldEntry {
	id: number;
	title: string;
	/** What a decision is recorded against: a new edit asks again. */
	ref: string;
	reasons: string[];
	decision: 'include' | 'exclude' | null;
}
export interface SnapshotIndex {
	generated: string;
	items: SnapshotEntry[];
	categories: { id: string; name: string; writable?: boolean }[];
	held: HeldEntry[];
}
