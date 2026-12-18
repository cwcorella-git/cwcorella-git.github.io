import { describe, it, expect } from 'vitest';
import { startQueue, nextIndex, prevIndex, playNext, pruneQueue, removeAt, moveTo, enqueue, clearUpcoming, parseQueue, shuffled, currentId, stamp, emptyQueue } from './queueLogic';

const ids = ['a', 'b', 'c', 'd'];
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };

describe('queue', () => {
	it('starts where you tapped, in list order', () => {
		const q = startQueue(ids, 'c');
		expect(q.ids).toEqual(ids); expect(currentId(q)).toBe('c');
		expect(startQueue(ids, 'zz')).toEqual(emptyQueue());
	});
	it('shuffle plays the tapped track first and keeps every track once', () => {
		const q = startQueue(ids, 'c', true, seq(0.1, 0.9, 0.5));
		expect(q.ids[0]).toBe('c'); expect(q.index).toBe(0);
		expect([...q.ids].sort()).toEqual(ids);
		expect(shuffled(ids, seq(0.3)).sort()).toEqual(ids);
	});
	it('next: advances, stops at the end, wraps on repeat all, repeats one only when a track ends', () => {
		const end = { ids, index: 3 };
		expect(nextIndex({ ids, index: 1 }, 'off', true)).toBe(2);
		expect(nextIndex(end, 'off', true)).toBeNull();
		expect(nextIndex(end, 'all', true)).toBe(0);
		expect(nextIndex({ ids, index: 1 }, 'one', true)).toBe(1);
		expect(nextIndex({ ids, index: 1 }, 'one', false)).toBe(2); // pressing next still moves on
		expect(nextIndex(emptyQueue(), 'all', true)).toBeNull();
	});
	it('previous restarts a track already underway, otherwise steps back, never below the first', () => {
		expect(prevIndex({ ids, index: 2 }, 10)).toBe(2);
		expect(prevIndex({ ids, index: 2 }, 1)).toBe(1);
		expect(prevIndex({ ids, index: 0 }, 1)).toBe(0);
	});
	it('play next puts a track right after the current one, once', () => {
		const q = playNext({ ids, index: 1 }, 'd');
		expect(q.ids).toEqual(['a', 'b', 'd', 'c']); expect(currentId(q)).toBe('b');
		const earlier = playNext({ ids, index: 2 }, 'a');
		expect(earlier.ids).toEqual(['b', 'c', 'a', 'd']); expect(currentId(earlier)).toBe('c');
		expect(playNext(emptyQueue(), 'x')).toEqual({ ids: ['x'], index: 0 });
	});
	it('play next on the playing track changes nothing', () => {
		const q = { ids, index: 1 };
		expect(playNext(q, 'b')).toEqual(q);
	});
	it('pruning keeps the playing track even if it left the list', () => {
		const q = pruneQueue({ ids, index: 1 }, new Set(['c', 'd']));
		expect(q.ids).toEqual(['b', 'c', 'd']); expect(currentId(q)).toBe('b');
	});
	it('formats time', () => { expect(stamp(65)).toBe('1:05'); expect(stamp(undefined)).toBe('0:00'); });
	it('removing keeps the playing track playing', () => {
		expect(removeAt({ ids, index: 2 }, 0)).toEqual({ ids: ['b', 'c', 'd'], index: 1 });
		expect(removeAt({ ids, index: 2 }, 3)).toEqual({ ids: ['a', 'b', 'c'], index: 2 });
		expect(removeAt({ ids, index: 3 }, 3)).toEqual({ ids: ['a', 'b', 'c'], index: 2 });
		expect(removeAt({ ids, index: 1 }, 9)).toEqual({ ids, index: 1 });
	});
	it('moving follows the playing track', () => {
		const q = moveTo({ ids, index: 1 }, 3, 0);
		expect(q.ids).toEqual(['d', 'a', 'b', 'c']); expect(currentId(q)).toBe('b');
		expect(currentId(moveTo({ ids, index: 1 }, 1, 3))).toBe('b');
		expect(moveTo({ ids, index: 1 }, 1, 9)).toEqual({ ids, index: 1 });
	});
	it('add to queue appends once; clear drops only what is after the playing track', () => {
		expect(enqueue({ ids, index: 1 }, 'x').ids).toEqual([...ids, 'x']);
		expect(enqueue({ ids, index: 1 }, 'd')).toEqual({ ids, index: 1 });
		expect(enqueue(emptyQueue(), 'x')).toEqual({ ids: ['x'], index: 0 });
		expect(clearUpcoming({ ids, index: 1 })).toEqual({ ids: ['a', 'b'], index: 1 });
	});
	it('reads a saved queue, and shrugs off garbage', () => {
		expect(parseQueue(JSON.stringify({ ids, index: 2 }))).toEqual({ ids, index: 2 });
		for (const bad of [null, '', '{', '{"ids":[1],"index":0}', '{"ids":["a"],"index":5}']) expect(parseQueue(bad)).toEqual(emptyQueue());
	});
});
