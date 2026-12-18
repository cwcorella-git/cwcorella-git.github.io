// Pure logic for the music player's queue: what plays next, previous, shuffled, queued. No audio, no Svelte.
export type Repeat = 'off' | 'all' | 'one';
export interface Queue { ids: string[]; index: number }

export const emptyQueue = (): Queue => ({ ids: [], index: -1 });
export const currentId = (q: Queue): string | null => q.ids[q.index] ?? null;

/** Fisher–Yates over a copy. `rng` is injectable so tests are deterministic. */
export function shuffled<T>(items: readonly T[], rng: () => number = Math.random): T[] {
	const a = [...items];
	for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
	return a;
}

/** Play `startId` from a list. Shuffled: that track first, everything else after it in random order. */
export function startQueue(ids: readonly string[], startId: string, shuffle = false, rng: () => number = Math.random): Queue {
	const at = ids.indexOf(startId);
	if (at < 0) return emptyQueue();
	if (!shuffle) return { ids: [...ids], index: at };
	return { ids: [startId, ...shuffled(ids.filter((i) => i !== startId), rng)], index: 0 };
}

/** Where to go when the track ends (`ended`) or the user presses next. null = stop. */
export function nextIndex(q: Queue, repeat: Repeat, ended: boolean): number | null {
	if (q.index < 0) return null;
	if (ended && repeat === 'one') return q.index;
	if (q.index + 1 < q.ids.length) return q.index + 1;
	return repeat === 'all' && q.ids.length ? 0 : null;
}

/** Previous restarts the track when it is already a few seconds in, as every player does. */
export function prevIndex(q: Queue, positionSec: number): number {
	if (q.index <= 0 || positionSec > 3) return Math.max(q.index, 0);
	return q.index - 1;
}

/** Put a track right after the one playing ("play next"). A track already queued later moves up, not twice. */
export function playNext(q: Queue, id: string): Queue {
	if (q.index < 0) return { ids: [id], index: 0 };
	const cur = q.ids[q.index];
	if (cur === id) return q; // already playing: queueing it again would just replay it
	const rest = q.ids.filter((x, i) => i !== q.index && x !== id);
	const before = rest.slice(0, q.ids.slice(0, q.index).filter((x) => x !== id).length);
	const after = rest.slice(before.length);
	const ids = [...before, cur, id, ...after];
	return { ids, index: before.length };
}

/** Drop tracks that no longer exist (trashed, filtered away) while keeping the playing one where it is. */
export function pruneQueue(q: Queue, alive: ReadonlySet<string>): Queue {
	const cur = currentId(q);
	const ids = q.ids.filter((i) => alive.has(i) || i === cur);
	return { ids, index: cur ? ids.indexOf(cur) : -1 };
}

/** Take the track at `i` out of the queue. Removing the playing one leaves the next in its place (index unchanged). */
export function removeAt(q: Queue, i: number): Queue {
	if (i < 0 || i >= q.ids.length) return q;
	const ids = q.ids.filter((_, k) => k !== i);
	const index = i < q.index ? q.index - 1 : q.index;
	return { ids, index: index >= ids.length ? ids.length - 1 : index };
}

/** Move the track at `from` to `to`; the playing track stays the playing track wherever it lands. */
export function moveTo(q: Queue, from: number, to: number): Queue {
	if (from === to || from < 0 || to < 0 || from >= q.ids.length || to >= q.ids.length) return q;
	const cur = currentId(q);
	const ids = [...q.ids];
	const [m] = ids.splice(from, 1);
	ids.splice(to, 0, m);
	return { ids, index: cur ? ids.indexOf(cur) : -1 };
}

/** Add to the end ("add to queue"). A track already waiting later is left where it is. */
export function enqueue(q: Queue, id: string): Queue {
	if (q.index < 0) return { ids: [id], index: 0 };
	return q.ids.indexOf(id) > q.index ? q : { ids: [...q.ids, id], index: q.index };
}

/** Everything after the playing track, dropped. The playing track stays. */
export const clearUpcoming = (q: Queue): Queue => (q.index < 0 ? q : { ids: q.ids.slice(0, q.index + 1), index: q.index });

/** A saved queue read back from storage: anything malformed is an empty queue. */
export function parseQueue(raw: string | null): Queue {
	try {
		const v = JSON.parse(raw ?? '');
		if (Array.isArray(v?.ids) && v.ids.every((x: unknown) => typeof x === 'string') && Number.isInteger(v.index) && v.index < v.ids.length) return { ids: v.ids, index: Math.max(v.index, -1) };
	} catch { /* none saved */ }
	return emptyQueue();
}

export const stamp = (s: number | undefined | null): string => {
	if (!s || !Number.isFinite(s) || s < 0) return '0:00';
	const m = Math.floor(s / 60), r = Math.floor(s % 60);
	return `${m}:${String(r).padStart(2, '0')}`;
};
