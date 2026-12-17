// Pure list logic for /papers: what is shown, in which group.
export interface Paper {
	id: string;
	name: string;
	ext: string;
	bytes: number;
	mtimeMs: number | null;
	addedAt: string;
	category: string;
	tags: string[];
	also: { name: string; category: string }[];
	deletedAt: string | null;
	viewable: boolean;
}

export interface PaperFilter {
	query: string;
	category: string; // '' = all; a category includes its subfolders
	tag: string;
	trashed: boolean;
}

/** Every folder a paper sits in, the noted copies included. */
const homes = (p: Paper) => [p.category, ...p.also.map((a) => a.category)];
const within = (home: string, category: string) => home === category || home.startsWith(category + '/');

export function filterPapers(papers: Paper[], f: PaperFilter): Paper[] {
	const words = f.query.toLowerCase().split(/\s+/).filter(Boolean);
	return papers.filter((p) => {
		if (!!p.deletedAt !== f.trashed) return false;
		if (f.category && !homes(p).some((h) => within(h, f.category))) return false;
		if (f.tag && !p.tags.includes(f.tag)) return false;
		const hay = [p.name, ...p.also.map((a) => a.name), ...homes(p), ...p.tags].join(' ').toLowerCase();
		return words.every((w) => hay.includes(w));
	});
}

/** Categories with counts, parents included, in name order. */
export function categoriesOf(papers: Paper[]): [string, number][] {
	const counts = new Map<string, number>();
	for (const p of papers) {
		if (p.deletedAt) continue;
		const all = new Set<string>();
		for (const h of homes(p)) {
			const parts = h ? h.split('/') : [];
			parts.forEach((_, i) => all.add(parts.slice(0, i + 1).join('/')));
		}
		for (const c of all) counts.set(c, (counts.get(c) ?? 0) + 1);
	}
	return [...counts].sort(([a], [b]) => a.localeCompare(b));
}

export const tagsOf = (papers: Paper[]): string[] =>
	[...new Set(papers.filter((p) => !p.deletedAt).flatMap((p) => p.tags))].sort();

export const parseTags = (text: string): string[] => text.split(',').map((t) => t.trim()).filter(Boolean);
