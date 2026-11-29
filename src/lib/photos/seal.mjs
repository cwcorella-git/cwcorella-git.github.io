// Sealing for the photo capsule. Environment-neutral (only globalThis.crypto), so the browser
// viewer can import this exact file. Same primitives as src/lib/admin/crypto.ts:
// AES-256-GCM; key = PBKDF2-SHA256 200k (passphrase) or the raw 32-byte key (rawkey).
//
// Binary blob ("CWP1"), used for photo bytes (display, thumb, original):
//   0..3   "CWP1"          magic + format version
//   4      mode            0 = passphrase, 1 = rawkey
//   5..20  salt (16)       PBKDF2 salt; zeros in rawkey mode
//   21..32 iv   (12)       random per blob
//   33..   ciphertext+tag  AES-256-GCM, with bytes 0..20 (magic, mode, salt) as authenticated data,
//                          so the header cannot be altered without detection
// Index shards are NOT this format: they are the site's normal EncryptedDoc JSON {iv,ct,salt},
// so adminState.decryptContent() opens them unchanged.

const MAGIC = [0x43, 0x57, 0x50, 0x31];
const HEAD = 33;
const te = new TextEncoder();
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
export const b64 = (u8) => btoa(String.fromCharCode(...u8));
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function importRaw(input) {
	const s = input.trim();
	let bytes = null;
	if (/^[0-9a-fA-F]{64}$/.test(s)) bytes = Uint8Array.from(s.match(/../g).map((h) => parseInt(h, 16)));
	else { try { const u = unb64(s); if (u.length === 32) bytes = u; } catch { /* not base64 */ } }
	if (!bytes) throw new Error('raw key must be 64 hex chars or 44 base64 chars');
	return crypto.subtle.importKey('raw', bytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function derive(secret, salt) {
	const km = await crypto.subtle.importKey('raw', te.encode(secret), 'PBKDF2', false, ['deriveKey']);
	return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200_000, hash: 'SHA-256' }, km,
		{ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/**
 * One sealer per run. Passphrase mode derives its key ONCE for a random run salt (200k PBKDF2
 * rounds per file would take hours at thousands of photos); every blob carries that salt, and
 * `open` caches by salt, so a reader also derives once per run. A fresh random IV per blob keeps
 * AES-GCM safe at this volume.
 */
export async function makeSealer(secret, mode = 'passphrase') {
	if (mode !== 'passphrase' && mode !== 'rawkey') throw new Error('mode must be passphrase or rawkey');
	const rawKey = mode === 'rawkey' ? await importRaw(secret) : null;
	const runSalt = mode === 'passphrase' ? crypto.getRandomValues(new Uint8Array(16)) : new Uint8Array(16);
	const cache = new Map();
	const keyFor = async (m, salt) => {
		if (m === 1) return rawKey ?? (await importRaw(secret));
		const id = hex(salt);
		if (!cache.has(id)) cache.set(id, derive(secret, salt));
		return cache.get(id);
	};
	return {
		mode,
		async seal(bytes) {
			const iv = crypto.getRandomValues(new Uint8Array(12));
			const m = mode === 'rawkey' ? 1 : 0;
			const head = new Uint8Array(21);
			head.set(MAGIC, 0); head[4] = m; head.set(runSalt, 5);
			const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: head }, await keyFor(m, runSalt), bytes));
			const out = new Uint8Array(HEAD + ct.length);
			out.set(head, 0); out.set(iv, 21); out.set(ct, HEAD);
			return out;
		},
		/** Throws on a wrong key or any tampered byte (GCM tag). */
		async open(blob) {
			if (blob.length < HEAD + 16 || MAGIC.some((b, i) => blob[i] !== b)) throw new Error('not a CWP1 blob');
			const key = await keyFor(blob[4], blob.slice(5, 21));
			return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.slice(21, 33), additionalData: blob.slice(0, 21) }, key, blob.slice(HEAD)));
		},
		/** The site's EncryptedDoc JSON, openable by adminState.decryptContent(). */
		async sealDoc(text) {
			const iv = crypto.getRandomValues(new Uint8Array(12));
			const salt = mode === 'passphrase' ? crypto.getRandomValues(new Uint8Array(16)) : null;
			const key = mode === 'rawkey' ? rawKey : await derive(secret, salt);
			const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(text)));
			return { iv: b64(iv), ct: b64(ct), salt: salt ? b64(salt) : '' };
		},
		async openDoc(enc) {
			const key = enc.salt === '' ? (rawKey ?? (await importRaw(secret))) : await derive(secret, unb64(enc.salt));
			const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.iv) }, key, unb64(enc.ct));
			return new TextDecoder().decode(pt);
		}
	};
}
