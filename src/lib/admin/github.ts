
const REPO = 'cwcorella-git/cwcorella-git.github.io';
const API = 'https://api.github.com';

function toBase64(str: string): string {
	return btoa(unescape(encodeURIComponent(str)));
}

/** Base64 of raw bytes (binary files like a thumbnail), as opposed to toBase64, which encodes a UTF-8 string. */
export function bytesToBase64(bytes: Uint8Array): string {
	let bin = '';
	for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(bin);
}

function fromBase64(b64: string): string {
	return decodeURIComponent(escape(atob(b64)));
}

export async function validatePAT(pat: string): Promise<boolean> {
	const res = await fetch(`${API}/user`, {
		headers: { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github+json' }
	});
	return res.ok;
}

export async function getFile(pat: string, path: string): Promise<{ content: string; sha: string }> {
	const res = await fetch(`${API}/repos/${REPO}/contents/${path}`, {
		headers: { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github+json' }
	});
	if (!res.ok) {
		if (res.status === 404) throw new Error('FILE_NOT_FOUND');
		throw new Error(`GitHub API error: ${res.status}`);
	}
	const data = await res.json();
	// data.content is base64, may have newlines
	const content = fromBase64(data.content.replace(/\n/g, ''));
	return { content, sha: data.sha };
}

/**
 * A file's text, or null if it does not exist. Uses the raw media type, which (unlike the default
 * contents response) returns files over 1 MB: an encrypted photo index shard can exceed that.
 */
export async function getRawFile(pat: string, path: string): Promise<string | null> {
	const res = await fetch(`${API}/repos/${REPO}/contents/${path}`, {
		headers: { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github.raw+json' },
		cache: 'no-store'
	});
	if (res.status === 404) return null;
	if (!res.ok) throw new Error(`GitHub API error: ${res.status}`);
	return res.text();
}

export async function putFile(
	pat: string,
	path: string,
	content: string,
	sha: string | null,
	message: string
): Promise<void> {
	const body: Record<string, unknown> = {
		message,
		content: toBase64(content)
	};
	if (sha) body.sha = sha;

	const res = await fetch(`${API}/repos/${REPO}/contents/${path}`, {
		method: 'PUT',
		headers: {
			Authorization: `Bearer ${pat}`,
			Accept: 'application/vnd.github+json',
			'Content-Type': 'application/json'
		},
		body: JSON.stringify(body)
	});
	if (!res.ok) {
		const err = await res.json().catch(() => ({}));
		throw new Error(err.message || `GitHub API error: ${res.status}`, { cause: res.status });
	}
}


// ── Git Data API — atomic multi-file commit ──────────────────────────────
//
// commitFiles(pat, updates, message, deletions?)
//   updates:   [{ path, content }]  files to create/update
//   deletions: ['path/to/file']     files to remove (sha: null in tree)
//
// Uses the low-level Git blobs/trees/commits/refs API so there is no
// blob-SHA conflict and no 1MB content limit. Retries once on 422
// "not a fast forward" (GitHub Actions race on the ref update).

export async function commitFiles(
	pat: string,
	updates: { path: string; content: string | Uint8Array }[],
	message: string,
	deletions: string[] = []
): Promise<void> {
	const headers = {
		Authorization: `Bearer ${pat}`,
		Accept: 'application/vnd.github+json',
		'Content-Type': 'application/json'
	};

	// main also moves on its own (snapshot timer, workstation pushes), so the ref is only
	// fast-forwarded; if it moved meanwhile, the same files go onto the new head.
	let blobShas: string[] | undefined;
	for (let attempt = 1; ; attempt++) {
		// 1. Current HEAD commit SHA (never from the browser cache: GitHub marks it fresh for a minute)
		const refRes = await fetch(`${API}/repos/${REPO}/git/ref/heads/main`, { headers, cache: 'no-store' });
		if (refRes.status === 401 || refRes.status === 403) throw new Error('GITHUB_AUTH', { cause: refRes.status });
		if (!refRes.ok) throw new Error(`Failed to get ref: ${refRes.status}`);
		const headSha: string = (await refRes.json()).object.sha;

		// 2. Current tree SHA
		const commitRes = await fetch(`${API}/repos/${REPO}/git/commits/${headSha}`, { headers });
		if (!commitRes.ok) throw new Error(`Failed to get commit: ${commitRes.status}`);
		const treeSha: string = (await commitRes.json()).tree.sha;

		// 3. Create a blob for each updated file (parallel, once)
		blobShas ??= await Promise.all(updates.map(async ({ content }) => {
			const res = await fetch(`${API}/repos/${REPO}/git/blobs`, {
				method: 'POST', headers,
				body: JSON.stringify({ content: typeof content === 'string' ? toBase64(content) : bytesToBase64(content), encoding: 'base64' })
			});
			if (!res.ok) throw new Error(`Failed to create blob: ${res.status}`);
			return (await res.json()).sha as string;
		}));

		// 4. Create tree: updates + deletions (sha: null removes a file)
		const treeEntries = [
			...updates.map(({ path }, i) => ({ path, mode: '100644', type: 'blob', sha: blobShas![i] })),
			...deletions.map(path => ({ path, mode: '100644', type: 'blob', sha: null }))
		];
		const treeRes = await fetch(`${API}/repos/${REPO}/git/trees`, {
			method: 'POST', headers,
			body: JSON.stringify({ base_tree: treeSha, tree: treeEntries })
		});
		if (!treeRes.ok) throw new Error(`Failed to create tree: ${treeRes.status}`);
		const newTreeSha: string = (await treeRes.json()).sha;

		// 5. Create commit
		const newCommitRes = await fetch(`${API}/repos/${REPO}/git/commits`, {
			method: 'POST', headers,
			body: JSON.stringify({ message, tree: newTreeSha, parents: [headSha] })
		});
		if (!newCommitRes.ok) throw new Error(`Failed to create commit: ${newCommitRes.status}`);
		const newCommitSha: string = (await newCommitRes.json()).sha;

		// 6. Fast-forward the ref
		const patchRes = await fetch(`${API}/repos/${REPO}/git/refs/heads/main`, {
			method: 'PATCH', headers,
			body: JSON.stringify({ sha: newCommitSha, force: false })
		});
		if (patchRes.ok) return;
		if (patchRes.status === 422 && attempt < 4) continue;
		const patchErr = await patchRes.json().catch(() => ({}));
		throw new Error(patchErr.message || `Failed to update ref: ${patchRes.status}`);
	}
}

