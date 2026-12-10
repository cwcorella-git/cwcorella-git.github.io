// Pure logic for /feeds. The data is a snapshot (src/lib/feeds.json) written by the
// workstation's export job (operations: tools/export-feeds.py). Nothing here
// fetches: the public page has no runtime dependency on the workstation.

export interface FeedItem { title: string; url: string; feed: string; published: number }
export interface FeedFolder { name: string; items: FeedItem[] }
export interface FeedSnapshot { generated: number; folders: FeedFolder[] }

/** http(s) only: a feed item can carry a javascript: URL and the page puts it in an href. */
export function safeUrl(u: unknown): string {
	return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : '';
}

/** Items to show: one folder or all merged, newest first. Unknown folder = all. */
export function itemsFor(snap: FeedSnapshot, folder: string): (FeedItem & { folder: string })[] {
	const pick = snap.folders.some((f) => f.name === folder) ? snap.folders.filter((f) => f.name === folder) : snap.folders;
	return pick
		.flatMap((f) => f.items.map((i) => ({ ...i, folder: f.name })))
		.sort((a, b) => b.published - a.published);
}

export function ago(nowSec: number, thenSec: number): string {
	if (!thenSec) return '';
	const s = Math.max(0, nowSec - thenSec);
	if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
	if (s < 86400) return `${Math.round(s / 3600)}h ago`;
	return `${Math.round(s / 86400)}d ago`;
}
