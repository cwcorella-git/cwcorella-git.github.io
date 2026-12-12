/** The browser's side of the encrypted snapshot: make the keys once, read, record decisions. */
import { commitFiles, getRawFile } from '$lib/admin/github';
import type { EncryptedDoc } from '$lib/admin/crypto';
import { VG_DIR, VG_URL, generateKeys, importPrivate, open, type SnapshotIndex } from './capsule';

type Decrypt = (doc: EncryptedDoc) => Promise<string>;

export interface Snapshot {
	index: SnapshotIndex;
	read(file: string): Promise<{ title: string; content: string }>;
}

/**
 * Create the keypair if the repo has none, or if the content key has changed
 * since (the job then rewrites everything under the new one). Asks GitHub, not
 * the deployed site, which can lag a commit by minutes and would invite a
 * second keypair.
 */
export async function ensureKeys(
	pat: string,
	encrypt: (text: string) => Promise<EncryptedDoc>,
	decrypt: Decrypt
): Promise<boolean> {
	const priv = await getRawFile(pat, `${VG_DIR}/private.enc`);
	if (priv) {
		try {
			await decrypt(JSON.parse(priv));
			return false;
		} catch (e) {
			if (!(e instanceof Error && e.name === 'OperationError')) throw e;
		}
	}
	const keys = await generateKeys();
	await commitFiles(
		pat,
		[
			{ path: `${VG_DIR}/public.json`, content: JSON.stringify({ spki: keys.spki }) },
			{ path: `${VG_DIR}/private.enc`, content: JSON.stringify(await encrypt(keys.pkcs8)) }
		],
		'journals: snapshot keys'
	);
	return true;
}

/** null if no snapshot has been published yet. */
export async function openSnapshot(decrypt: Decrypt): Promise<Snapshot | null> {
	const bytes = async (path: string) => {
		const res = await fetch(`${VG_URL}/${path}`, { cache: 'no-cache' });
		return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
	};
	const [priv, index] = [await bytes('private.enc'), await bytes('index.bin')];
	if (!priv || !index) return null;
	const key = await importPrivate(await decrypt(JSON.parse(new TextDecoder().decode(priv))));
	return {
		index: await open<SnapshotIndex>(key, index),
		read: async (file) => {
			const sealed = await bytes(`n/${file}`);
			if (!sealed) throw new Error('not in the snapshot');
			return open(key, sealed);
		}
	};
}

export async function recordDecision(pat: string, ref: string, decision: 'include' | 'exclude'): Promise<void> {
	const path = `${VG_DIR}/decisions.json`;
	const all = JSON.parse((await getRawFile(pat, path)) ?? '{}');
	all[ref] = decision;
	await commitFiles(pat, [{ path, content: JSON.stringify(all) }], 'journals: snapshot decision');
}
