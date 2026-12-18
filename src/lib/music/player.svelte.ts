// The music player: one <audio> for the whole site, so playback survives navigation. The queue is pure
// (queueLogic.ts); this module is the thin part that touches the element, the signed stream link and Media Session.
import type { PhotoEntry } from '$lib/photos/photosLogic';
import type { ContainerApi } from '$lib/photos/containerApi';
import { emptyQueue, currentId, startQueue, nextIndex, prevIndex, playNext, pruneQueue, type Queue, type Repeat } from './queueLogic';

const VOLUME_KEY = 'cwc-music-volume';

function makePlayer() {
	let _q = $state<Queue>(emptyQueue());
	let _tracks = $state<Record<string, PhotoEntry>>({});
	let _api: ContainerApi | null = null;
	let _playing = $state(false);
	let _loading = $state(false);
	let _error = $state('');
	let _pos = $state(0);
	let _dur = $state(0);
	let _repeat = $state<Repeat>('off');
	let _shuffle = $state(false);
	let _volume = $state(1);
	let el: HTMLAudioElement | null = null;
	let loadToken = 0;
	let linkAt = 0; // when the current stream link was issued (links last 6 h; refresh well before)
	let retried = ''; // track id whose link we already refreshed after an error
	let failures = 0; // tracks in a row that would not play, so a dead queue cannot spin
	const LINK_MAX_AGE_MS = 5 * 3600 * 1000;

	const current = () => { const id = currentId(_q); return id ? _tracks[id] ?? null : null; };

	function audio(): HTMLAudioElement {
		if (el) return el;
		el = new Audio();
		el.preload = 'metadata';
		try { const v = parseFloat(localStorage.getItem(VOLUME_KEY) ?? ''); if (v >= 0 && v <= 1) _volume = v; } catch { /* private mode */ }
		el.volume = _volume;
		el.onplay = () => { _playing = true; _error = ''; failures = 0; };
		el.onpause = () => (_playing = false);
		el.ontimeupdate = () => (_pos = el!.currentTime);
		el.ondurationchange = () => (_dur = Number.isFinite(el!.duration) ? el!.duration : 0);
		el.onended = () => step(true);
		el.onerror = () => {
			const id = currentId(_q);
			// A rejected or expired link: ask for a fresh one once, at the same spot, before giving up on the track.
			if (id && retried !== id) { retried = id; void load(_pos); return; }
			_loading = false; _error = 'This track could not be played.';
			if (++failures < Math.min(5, _q.ids.length) && nextIndex(_q, 'off', false) !== null) step(false);
		};
		if ('mediaSession' in navigator) {
			const ms = navigator.mediaSession;
			ms.setActionHandler('play', () => void el?.play());
			ms.setActionHandler('pause', () => el?.pause());
			ms.setActionHandler('previoustrack', () => player.prev());
			ms.setActionHandler('nexttrack', () => player.next());
			ms.setActionHandler('seekto', (d) => { if (el && d.seekTime != null) el.currentTime = d.seekTime; });
		}
		return el;
	}

	async function load(resumeAt = 0) {
		const t = current();
		if (!t || !_api) return;
		const mine = ++loadToken;
		if (resumeAt === 0) retried = '';
		_loading = true; _error = ''; _pos = resumeAt; _dur = t.durationSec ?? 0;
		try {
			const url = await _api.streamUrl(t.id);
			if (mine !== loadToken) return; // the user moved on while the link was being issued
			const a = audio();
			linkAt = Date.now();
			a.src = url;
			if (resumeAt > 0) a.currentTime = resumeAt;
			await a.play();
			if ('mediaSession' in navigator) {
				navigator.mediaSession.metadata = new MediaMetadata({ title: t.title || t.orig.name, artist: t.people.join(', '), album: t.album });
			}
		} catch (e) {
			if (mine === loadToken) _error = e instanceof Error && e.name !== 'NotAllowedError' ? e.message : 'Press play to start.';
		} finally {
			if (mine === loadToken) _loading = false;
		}
	}

	function step(ended: boolean) {
		const n = nextIndex(_q, _repeat, ended);
		if (n === null) { _playing = false; return; }
		_q = { ..._q, index: n };
		void load();
	}

	const player = {
		get queue() { return _q; },
		get current() { return current(); },
		get playing() { return _playing; },
		get loading() { return _loading; },
		get error() { return _error; },
		get position() { return _pos; },
		get duration() { return _dur; },
		get repeat() { return _repeat; },
		get shuffle() { return _shuffle; },
		get volume() { return _volume; },
		/** Play `id` from `list` (what the page is showing, in order). */
		play(list: PhotoEntry[], id: string, api: ContainerApi) {
			_api = api;
			_tracks = { ..._tracks, ...Object.fromEntries(list.map((e) => [e.id, e])) };
			_q = startQueue(list.map((e) => e.id), id, _shuffle);
			void load();
		},
		toggle() {
			if (!el || !el.src) return;
			if (!el.paused) { el.pause(); return; }
			// Paused for hours, or the last attempt failed: the old link may be dead, so take a new one.
			if (_error || Date.now() - linkAt > LINK_MAX_AGE_MS) void load(_pos); else void el.play();
		},
		next() { step(false); },
		prev() {
			const i = prevIndex(_q, _pos);
			if (i === _q.index) { if (el) el.currentTime = 0; return; }
			_q = { ..._q, index: i }; void load();
		},
		seek(sec: number) { if (el) el.currentTime = sec; },
		queueNext(e: PhotoEntry, api: ContainerApi) {
			_api = api; _tracks = { ..._tracks, [e.id]: e };
			const empty = _q.index < 0;
			_q = playNext(_q, e.id);
			if (empty) void load();
		},
		/** Drop queued tracks that no longer exist (trashed); the playing one stays. */
		prune(alive: ReadonlySet<string>) {
			if (!_q.ids.some((i) => !alive.has(i) && i !== currentId(_q))) return;
			_q = pruneQueue(_q, alive);
		},
		setVolume(v: number) {
			_volume = Math.min(1, Math.max(0, v));
			if (el) el.volume = _volume;
			try { localStorage.setItem(VOLUME_KEY, String(_volume)); } catch { /* private mode */ }
		},
		cycleRepeat() { _repeat = _repeat === 'off' ? 'all' : _repeat === 'all' ? 'one' : 'off'; },
		toggleShuffle() { _shuffle = !_shuffle; },
		stop() { loadToken++; el?.pause(); if (el) el.removeAttribute('src'); _q = emptyQueue(); _playing = false; _pos = 0; _dur = 0; _error = ''; }
	};
	return player;
}

export const player = makePlayer();
