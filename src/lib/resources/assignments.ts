// Which of the operator's projects a link belongs to. Private: the file that holds
// this is sealed under the content key (static/docs/private/resource-assignments.enc)
// and the public tab never reads it. Pure, so it is tested.

export interface Assignments {
	v: 1;
	/** Project names, in the order the operator made them. */
	projects: string[];
	/** Link id -> the projects it is assigned to. */
	byId: Record<string, string[]>;
}

export const ASSIGNMENTS_PATH = 'static/docs/private/resource-assignments.enc';
export const emptyAssignments = (): Assignments => ({ v: 1, projects: [], byId: {} });

const clean = (s: string) => s.trim().replace(/\s+/g, ' ').slice(0, 60);

/** Parse and repair stored JSON; anything unreadable becomes empty, never a throw. */
export function parseAssignments(text: string): Assignments {
	let raw: unknown;
	try { raw = JSON.parse(text); } catch { return emptyAssignments(); }
	if (!raw || typeof raw !== 'object') return emptyAssignments();
	const r = raw as Partial<Assignments>;
	const out = emptyAssignments();
	if (Array.isArray(r.projects)) for (const p of r.projects) if (typeof p === 'string' && clean(p) && !out.projects.includes(clean(p))) out.projects.push(clean(p));
	if (r.byId && typeof r.byId === 'object') {
		for (const [id, ps] of Object.entries(r.byId)) {
			if (!Array.isArray(ps)) continue;
			const kept = [...new Set(ps.filter((p): p is string => typeof p === 'string').map(clean))].filter((p) => out.projects.includes(p));
			if (kept.length) out.byId[id] = kept;
		}
	}
	return out;
}

export const serializeAssignments = (a: Assignments): string => JSON.stringify(a);

/** Assign a link to a project, creating the project if it is new. Returns a new object. */
export function assign(a: Assignments, id: string, project: string): Assignments {
	const p = clean(project);
	if (!p) return a;
	const projects = a.projects.includes(p) ? a.projects : [...a.projects, p];
	const cur = a.byId[id] ?? [];
	if (cur.includes(p)) return { ...a, projects };
	return { ...a, projects, byId: { ...a.byId, [id]: [...cur, p] } };
}

/** Take a link off a project. The project stays, even if now empty. */
export function unassign(a: Assignments, id: string, project: string): Assignments {
	const cur = a.byId[id];
	if (!cur?.includes(project)) return a;
	const next = cur.filter((p) => p !== project);
	const byId = { ...a.byId };
	if (next.length) byId[id] = next; else delete byId[id];
	return { ...a, byId };
}

/** Remove a project and every assignment to it. */
export function removeProject(a: Assignments, project: string): Assignments {
	const byId: Record<string, string[]> = {};
	for (const [id, ps] of Object.entries(a.byId)) {
		const next = ps.filter((p) => p !== project);
		if (next.length) byId[id] = next;
	}
	return { ...a, projects: a.projects.filter((p) => p !== project), byId };
}

export const projectsFor = (a: Assignments, id: string): string[] => a.byId[id] ?? [];

/** Keep only links assigned to `project`; an empty project keeps all. */
export function inProject<T extends { id: string }>(a: Assignments, items: T[], project: string): T[] {
	return project ? items.filter((r) => (a.byId[r.id] ?? []).includes(project)) : items;
}
