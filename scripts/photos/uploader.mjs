// Where sealed blobs go. Every uploader takes ciphertext only and returns an id.
// Arweave data-item tags are PUBLIC and permanent: only generic, non-identifying tags are ever set.

import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const PUBLIC_TAGS = [{ name: 'App-Name', value: 'cwc-photo-capsule' }, { name: 'Content-Type', value: 'application/octet-stream' }];

/** Local outbox: writes the blob to a folder; id is `dry:<sha256 of blob>`. Costs nothing, reaches nothing. */
export function dryUploader(outbox) {
	mkdirSync(outbox, { recursive: true });
	return {
		name: 'dry',
		async upload(bytes) {
			const id = 'dry:' + createHash('sha256').update(bytes).digest('hex');
			writeFileSync(join(outbox, id.slice(4) + '.bin'), bytes);
			return id;
		},
		async fetch(id) {
			const p = join(outbox, id.replace(/^dry:/, '') + '.bin');
			if (!existsSync(p)) throw new Error('not in outbox: ' + id);
			return new Uint8Array(readFileSync(p));
		},
		async price() { return null; }
	};
}

/**
 * Arweave through ArDrive Turbo. Needs `npm i --no-save @ardrive/turbo-sdk` and a wallet JWK
 * file (path in ARWEAVE_WALLET), already funded with Turbo credits. UNVERIFIED against the live
 * network: written from the SDK's type definitions (authenticated({privateKey}), upload({data,
 * dataItemOpts}) -> {id}, getUploadCosts({bytes[]}) -> [{winc}]); no funds were spent to test.
 */
export async function turboUploader(walletPath, gateway = 'https://arweave.net') {
	let sdk;
	try { sdk = await import('@ardrive/turbo-sdk'); }
	catch { throw new Error('turbo uploader needs: npm i --no-save @ardrive/turbo-sdk'); }
	const jwk = JSON.parse(readFileSync(walletPath, 'utf8'));
	const turbo = sdk.TurboFactory.authenticated({ privateKey: jwk });
	return {
		name: 'turbo',
		async upload(bytes) {
			const r = await turbo.upload({ data: Buffer.from(bytes), dataItemOpts: { tags: PUBLIC_TAGS } });
			return r.id;
		},
		async fetch(id) {
			const res = await fetch(`${gateway}/${id}`);
			if (!res.ok) throw new Error(`gateway ${res.status} for ${id}`);
			return new Uint8Array(await res.arrayBuffer());
		},
		async price(sizes) {
			const rows = await turbo.getUploadCosts({ bytes: sizes });
			return rows.reduce((a, r) => a + BigInt(r.winc), 0n); // winc; 1 credit = 1e12 winc
		}
	};
}
