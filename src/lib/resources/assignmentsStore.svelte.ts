// Loads and saves the sealed project assignments. Admin only: nothing here runs for a
// visitor, and the public tab's data never carries an assignment.
import { adminState } from '$lib/admin/state.svelte';
import { commitFiles } from '$lib/admin/github';
import type { EncryptedDoc } from '$lib/admin/crypto';
import { toast } from '$lib/admin/toast.svelte';
import {
	ASSIGNMENTS_PATH, emptyAssignments, parseAssignments, serializeAssignments,
	assign, unassign, removeProject, type Assignments
} from './assignments';

let _a = $state<Assignments>(emptyAssignments());
let _loaded = $state(false);
let _saving = $state(false);

async function save(next: Assignments) {
	if (!adminState.pat) { toast.error('No GitHub PAT loaded: the change was not saved.'); return; }
	const prev = _a;
	_a = next;
	_saving = true;
	try {
		const enc = await adminState.encryptContent(serializeAssignments(next));
		await commitFiles(adminState.pat, [{ path: ASSIGNMENTS_PATH, content: JSON.stringify(enc) }], 'admin: resource projects');
	} catch (e) {
		_a = prev;
		toast.error(e instanceof Error ? e.message : 'Saving projects failed.');
	} finally {
		_saving = false;
	}
}

export const assignmentsStore = {
	get data() { return _a; },
	get loaded() { return _loaded; },
	get saving() { return _saving; },
	async load() {
		if (_loaded) return;
		try {
			const res = await fetch('/docs/private/resource-assignments.enc', { cache: 'no-store' });
			if (res.ok) _a = parseAssignments(await adminState.decryptContent((await res.json()) as EncryptedDoc));
			_loaded = true;
		} catch {
			toast.error('Could not read the project assignments.');
		}
	},
	assign: (id: string, project: string) => save(assign(_a, id, project)),
	unassign: (id: string, project: string) => save(unassign(_a, id, project)),
	removeProject: (project: string) => save(removeProject(_a, project))
};
