/**
 * Passkey sign-in: a passkey's PRF output (a secret that never leaves the device's password
 * manager except to this origin) encrypts the admin secrets. Only the ciphertext is committed,
 * to a public file, so whoever holds the passkey holds admin.
 */
import type { KeyMode } from './state.svelte';

export const PASSKEY_PATH = 'static/passkey.json';

export interface Secrets {
	key: string;
	mode: KeyMode;
	pat: string;
	libraryToken: string;
}

export interface PasskeyEntry {
	/** credential id, base64 */
	id: string;
	/** hostname the passkey belongs to */
	rp: string;
	created: string;
	iv: string;
	ct: string;
}

const PRF_SALT = new TextEncoder().encode('cwcorella-admin-v1');

export const b64 = (b: ArrayBuffer | Uint8Array) =>
	btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function wrappingKey(prf: BufferSource): Promise<CryptoKey> {
	const material = await crypto.subtle.importKey('raw', prf, 'HKDF', false, ['deriveKey']);
	return crypto.subtle.deriveKey(
		{ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: PRF_SALT },
		material,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);
}

export async function seal(prf: BufferSource, secrets: Secrets): Promise<{ iv: string; ct: string }> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ct = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		await wrappingKey(prf),
		new TextEncoder().encode(JSON.stringify(secrets))
	);
	return { iv: b64(iv), ct: b64(ct) };
}

export async function open(prf: BufferSource, entry: { iv: string; ct: string }): Promise<Secrets> {
	const plain = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: unb64(entry.iv) },
		await wrappingKey(prf),
		unb64(entry.ct)
	);
	return JSON.parse(new TextDecoder().decode(plain)) as Secrets;
}

/** The newest entry for a credential replaces its older one. */
export const upsert = (all: PasskeyEntry[], entry: PasskeyEntry) => [
	...all.filter((e) => e.id !== entry.id),
	entry
];

export function parseEntries(json: string | null): PasskeyEntry[] {
	return json ? ((JSON.parse(json) as { entries?: PasskeyEntry[] }).entries ?? []) : [];
}

export const serialize = (entries: PasskeyEntry[]) => JSON.stringify({ v: 1, entries }, null, '\t') + '\n';

/** Entries usable on this hostname, as deployed. */
export async function deployedEntries(): Promise<PasskeyEntry[]> {
	try {
		const res = await fetch('/passkey.json', { cache: 'no-store' });
		if (!res.ok) return [];
		return parseEntries(await res.text()).filter((e) => e.rp === location.hostname);
	} catch {
		return [];
	}
}

const extensions = { prf: { eval: { first: PRF_SALT } } };

/** Ask one of these passkeys for its secret. Needs a user gesture. */
export async function usePasskey(ids: string[]): Promise<{ id: string; prf: BufferSource }> {
	const cred = (await navigator.credentials.get({
		publicKey: {
			rpId: location.hostname,
			challenge: crypto.getRandomValues(new Uint8Array(32)),
			allowCredentials: ids.map((id) => ({ type: 'public-key' as const, id: unb64(id) })),
			userVerification: 'required',
			extensions
		}
	})) as PublicKeyCredential;
	const prf = cred.getClientExtensionResults().prf?.results?.first;
	if (!prf) throw new Error('That passkey gave no secret. Use one saved in a manager that supports it.');
	return { id: b64(cred.rawId), prf };
}

/** Make a passkey. `prf` is absent where the browser only hands it out on a later sign-in. */
export async function createPasskey(): Promise<{ id: string; prf?: BufferSource }> {
	const cred = (await navigator.credentials.create({
		publicKey: {
			rp: { id: location.hostname, name: location.hostname },
			user: {
				id: crypto.getRandomValues(new Uint8Array(16)),
				name: 'admin',
				displayName: `${location.hostname} admin`
			},
			challenge: crypto.getRandomValues(new Uint8Array(32)),
			pubKeyCredParams: [
				{ type: 'public-key', alg: -7 },
				{ type: 'public-key', alg: -257 }
			],
			authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
			extensions
		}
	})) as PublicKeyCredential;
	const result = cred.getClientExtensionResults().prf;
	if (!result?.enabled && !result?.results) {
		throw new Error('This password manager cannot do it. Delete that passkey and save to another.');
	}
	return { id: b64(cred.rawId), prf: result.results?.first };
}
