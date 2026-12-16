// The signed-in half of the game-assets tab. The export seals it to the journal
// snapshot's public key; the private key opens with the content key.
import type { EncryptedDoc } from '$lib/admin/crypto';
import { VG_URL, importPrivate, open } from '$lib/journals/capsule';

export const PRIVATE_URL = '/docs/private/assets.bin';

export interface PrivateAsset { full?: Record<string, string | string[]>; projects?: string[]; state?: string; priority?: number | string; notes?: string; review?: string; tested?: string; evidence?: { kind?: string; text: string; source?: string }[] }
export interface PrivateFamily { full?: { title?: string; blender?: string; notes?: string }; id: string; title?: string; plan?: string; pick?: string; candidates?: string[]; accepted?: boolean; mine?: boolean; edited?: boolean }
export interface PrivateData { items: Record<string, PrivateAsset>; families: PrivateFamily[] }

export async function openPrivate(decrypt: (doc: EncryptedDoc) => Promise<string>): Promise<PrivateData> {
	const bytes = async (url: string) => {
		const res = await fetch(url, { cache: 'no-cache' });
		if (!res.ok) throw new Error(`${url}: ${res.status}`);
		return new Uint8Array(await res.arrayBuffer());
	};
	const doc = JSON.parse(new TextDecoder().decode(await bytes(`${VG_URL}/private.enc`)));
	return open<PrivateData>(await importPrivate(await decrypt(doc)), await bytes(PRIVATE_URL));
}
