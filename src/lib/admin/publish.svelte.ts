// One button for everything admin can change for visitors: scene, glass and nav
// go out as a single commit.
import { commitFiles } from '$lib/admin/github';
import { adminState } from '$lib/admin/state.svelte';
import { glassChanged, glassJson, markGlassPublished } from '$lib/admin/glassTune.svelte';
import { sceneChanged, sceneJson, markScenePublished } from '$lib/admin/sceneTune.svelte';
import { navState } from '$lib/nav/navState.svelte';

/** What differs from the published site, by name. */
export function pendingChanges(): string[] {
	const out: string[] = [];
	if (sceneChanged()) out.push('scene');
	if (glassChanged()) out.push('glass');
	if (navState.dirty) out.push('nav');
	return out;
}

export async function publishAll(): Promise<void> {
	if (!adminState.pat) throw new Error('No PAT loaded — cannot publish.');
	const pending = pendingChanges();
	const files: { path: string; content: string }[] = [];
	if (pending.includes('scene')) files.push({ path: 'static/scene.json', content: sceneJson() });
	if (pending.includes('glass')) files.push({ path: 'static/glass.json', content: glassJson() });
	if (pending.includes('nav')) files.push({ path: 'src/lib/content/nav.json', content: navState.json() });
	if (!files.length) return;
	await commitFiles(adminState.pat, files, `admin: publish ${pending.join(', ')}`);
	if (pending.includes('scene')) markScenePublished();
	if (pending.includes('glass')) markGlassPublished();
	if (pending.includes('nav')) navState.markPublished();
}
