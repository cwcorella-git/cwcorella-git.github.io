// The browser's real dependencies for promotePhoto: the container service, the GitHub repo, the content key.
import { adminState } from '$lib/admin/state.svelte';
import { commitFiles, getRawFile } from '$lib/admin/github';
import { getSealer, type PhotoState } from './photoState.svelte';
import type { Collection } from './collections';
import type { PromoteDeps } from './promote';

export async function browserDeps(coll: Collection, state: PhotoState): Promise<PromoteDeps> {
	const containerApi = state.api;
	const pat = adminState.pat;
	if (!pat) throw new Error('No GitHub token set. Add it in admin settings; it is needed to write the capsule index.');
	return {
		sealer: await getSealer(),
		container: {
			blob: (id, kind) => containerApi.bytes(id, kind),
			uploadSealed: (id, kind, b) => containerApi.uploadSealed(id, kind, b),
			markPromoted: (id, ids) => containerApi.markPromoted(id, ids),
			price: (sizes) => containerApi.arweavePrice(sizes),
			status: () => containerApi.arweaveStatus()
		},
		repo: {
			getRaw: (path) => getRawFile(pat, path),
			commit: (files, message) => commitFiles(pat, files, message)
		},
		now: () => new Date(),
		coll
	};
}
