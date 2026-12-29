<script lang="ts">
	import { UNDATED_TAG } from '$lib/photos/containerLogic';
	import { cleanTags } from '$lib/photos/lib.mjs';
	import { markKeys, markMode } from '$lib/photos/markLogic';
	import { goto } from '$app/navigation';
	import { tick, untrack } from 'svelte';
	import { adminState } from '$lib/admin/state.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { archiveState } from '$lib/admin/archive.svelte';
	import type { PhotoState } from '$lib/photos/photoState.svelte';
	import type { Collection } from '$lib/photos/collections';
	import PhotoThumb from '$lib/components/PhotoThumb.svelte';
	import { isVideoName } from '$lib/photos/containerLogic';
	import PhotoUploader from '$lib/components/PhotoUploader.svelte';
	import PhotoLightbox from '$lib/components/PhotoLightbox.svelte';
	import { resyncCapsule } from '$lib/photos/resync';
	import { browserDeps } from '$lib/photos/promoteDeps';
	import { toast } from '$lib/admin/toast.svelte';
	import { player } from '$lib/music/player.svelte';
	import { stamp } from '$lib/music/queueLogic';
	import {
		emptyFilter, filterEntries, groupTimeline, countBy, nextTagState, isFiltering, limitGroups, photosThrough, listTracks, isPlaylist, type TrackSort, type TrackGroup,
		suggestTags, suggestEditTags, pickTag, dropTag, describeDate, yearOf, isHidden, stillHidden, filterTagCounts, type Filter, type TagState, type PhotoEntry
	} from '$lib/photos/photosLogic';

	// One page for every collection (photos, memes): the route says which. Nothing below may name a collection.
	let { coll, photoState }: { coll: Collection; photoState: PhotoState } = $props();
	const uploadQueue = $derived(photoState.queue);

	// Admin only, like /library. Wait for session rehydration before bouncing.
	$effect(() => {
		if (adminState.initialized && !adminState.active && !archiveState.mode) goto('/');
	});
	$effect(() => {
		if (adminState.active && !photoState.started) photoState.load();
	});
	// Each stored upload appears in the timeline at once.
	$effect(() => uploadQueue.onPhoto((raw) => photoState.addUploaded(raw)));

	// ── filters ───────────────────────────────────────────────────────────
	let filter = $state<Filter>(emptyFilter());
	let newestFirst = $state(true);
	let tsort = $state<TrackSort>('artist');
	let tgroup = $state<TrackGroup>('');
	let panelOpen = $state(false);
	let showAllTags = $state(false);

	const all = $derived(photoState.entries);
	// A trashed track must leave the queue, or playback reaches it and stops. Never on an empty list (still loading).
	$effect(() => { if (coll.kind === 'audio' && all.length) { player.hydrate(all, photoState.api); player.prune(new Set(all.map((e) => e.id))); } });
	// Which hidden tags are switched on. Deliberately component state: a reload or leaving the page turns them off.
	let revealed = $state<string[]>([]);
	const hidden = $derived(stillHidden(coll.hiddenByDefault, revealed));

	const shown = $derived(filterEntries(all, filter, hidden));
	const groups = $derived(coll.kind === 'audio' ? listTracks(shown, tsort, tgroup) : groupTimeline(shown, newestFirst));
	// everything that may be seen right now: counts and choices come from this, never from hidden photos
	const pool = $derived(all.filter((e) => !isHidden(e, filter.include, hidden)));
	const allTags = $derived(countBy(all, (e) => e.tags));
	const tags = $derived(filterTagCounts(all, pool, coll.hiddenByDefault));
	const people = $derived(countBy(pool, (e) => e.people));
	const albums = $derived(countBy(pool, (e) => (e.album ? [e.album] : [])));
	const years = $derived([...new Set(pool.map(yearOf).filter((y): y is string => !!y))].sort());
	const visibleTags = $derived(showAllTags ? tags : tags.slice(0, 24));
	const videoCount = $derived(pool.filter((e) => isVideoName(e.orig.name)).length);
	const MEDIA = $derived([['', 'all', pool.length], ['photos', coll.many, pool.length - videoCount], ['videos', 'videos', videoCount]] as const);
	/** Collections: the tags you put on tracks yourself, most used first. The two kind marks are not collections. */
	const collections = $derived(coll.kind === 'audio' ? allTags.filter(([t]) => t !== 'mix' && t !== 'single').slice(0, 30) : []);
	const playlistCount = $derived(pool.filter(isPlaylist).length);
	const MODES = $derived([['', 'all', pool.length], ['singles', 'singles', pool.length - playlistCount], ['playlists', 'playlists', playlistCount]] as const);
	const activeCount = $derived(
		filter.include.length + filter.exclude.length + filter.people.length + (filter.album ? 1 : 0) + (filter.from ? 1 : 0) +
		(filter.to ? 1 : 0) + (filter.favoritesOnly ? 1 : 0) + (filter.undatedOnly ? 1 : 0) + revealed.length
	);

	const tagState = (t: string): TagState => (filter.include.includes(t) ? 'include' : filter.exclude.includes(t) ? 'exclude' : 'off');
	function cycleTag(t: string) {
		const next = nextTagState(tagState(t));
		filter.include = filter.include.filter((x) => x !== t);
		filter.exclude = filter.exclude.filter((x) => x !== t);
		if (next === 'include') filter.include = [...filter.include, t];
		if (next === 'exclude') filter.exclude = [...filter.exclude, t];
	}
	function togglePerson(p: string) {
		filter.people = filter.people.includes(p) ? filter.people.filter((x) => x !== p) : [...filter.people, p];
	}
	const clearFilters = () => { filter = emptyFilter(); revealed = []; };
	const toggleRevealed = (t: string) => (revealed = revealed.includes(t) ? revealed.filter((x) => x !== t) : [...revealed, t]);
	function includeTag(t: string) {
		filter.include = [...new Set([...filter.include, t])];
		filter.exclude = filter.exclude.filter((x) => x !== t);
	}

	// ── tags from the search box ──
	// Type a word and the tags that match it appear; picking one moves it out of the text into the filter.
	// The rest of the text stays, so tags and words combine: "swam" + [lake] = lake photos mentioning swam.
	let focused = $state(false);
	let hi = $state(-1);
	const suggestions = $derived(focused ? suggestTags(filter.text, tags, filter) : []);
	const activeTags = $derived([...filter.include.map((t) => ({ t, ex: false })), ...filter.exclude.map((t) => ({ t, ex: true }))]);
	function pick(t: string) { filter = pickTag(filter, t); hi = -1; }
	function onSearchKey(ev: KeyboardEvent) {
		const n = suggestions.length;
		if (n && ev.key === 'ArrowDown') { ev.preventDefault(); hi = (hi + 1) % n; }
		else if (n && ev.key === 'ArrowUp') { ev.preventDefault(); hi = (hi - 1 + n) % n; }
		else if (n && hi >= 0 && (ev.key === 'Enter' || ev.key === 'Tab')) { ev.preventDefault(); pick(suggestions[hi][0]); }
		else if (n && ev.key === 'Escape') { ev.stopPropagation(); focused = false; }
		else if (ev.key === 'Backspace' && !filter.text && activeTags.length) filter = dropTag(filter, activeTags[activeTags.length - 1].t);
	}

	// ── infinite scroll ───────────────────────────────────────────────────
	// The whole index is in memory, so "streaming" here means rendering the timeline in chunks as you
	// scroll (the VG gallery pages from its server instead). Thumbs fetch/decrypt only near the screen.
	const CHUNK = coll.kind === 'audio' ? 400 : 160; // sound rows are text only: take bigger bites
	let renderCount = $state(CHUNK);
	const windowed = $derived(limitGroups(groups, renderCount));
	const hasMore = $derived(renderCount < shown.length);
	let sentinel = $state<HTMLElement | undefined>();

	// A new filter or sort starts from the top; an upload arriving must not yank the window shut.
	$effect(() => {
		void JSON.stringify(filter); void newestFirst; void revealed;
		untrack(() => (renderCount = CHUNK));
	});
	$effect(() => {
		if (!sentinel || !hasMore) return;
		const io = new IntersectionObserver(([hit]) => { if (hit.isIntersecting) renderCount += CHUNK; }, { root: sentinel.closest('.page-content'), rootMargin: coll.kind === 'audio' ? '4000px' : '1500px' });
		io.observe(sentinel);
		return () => io.disconnect();
	});

	async function jump(key: string) {
		renderCount = Math.max(renderCount, photosThrough(groups, key)); // the target year must exist before we scroll to it
		await tick();
		// Sections use content-visibility:auto, so heights above the target are estimates until they are laid out
		// and the target keeps moving. A long smooth scroll aims at where it WAS. Jump, then re-aim until it holds.
		for (let i = 0; i < 6; i++) {
			const el = document.getElementById('y-' + key);
			if (!el) return;
			el.scrollIntoView({ block: 'start' });
			await new Promise((r) => setTimeout(r, 80));
			if (Math.abs(el.getBoundingClientRect().top - 72) < 80) break;
		}
	}

	// ── lightbox ──────────────────────────────────────────────────────────
	/** Play a whole artist or album, in the order shown (disc, track), as its own queue. */
	function playGroup(items: PhotoEntry[]) {
		const first = items.find((e) => e.source === 'container');
		if (first) player.play(items.filter((e) => e.source === 'container'), first.id, photoState.api);
	}
	const flat = $derived(groups.flatMap((y) => y.months.flatMap((m) => m.items)));
	let openId = $state<string | null>(null);

	// an open photo that just became hidden (tagged, or its switch turned off) closes, and stays closed
	$effect(() => { if (openId && !photoState.loading && !flat.some((e) => e.id === openId)) openId = null; });

	// ── bulk tagging (container photos only; the sealed capsule is read-only) ──
	let selecting = $state(false);
	let picked = $state<string[]>([]);
	let anchor = '';
	let bulkTags = $state('');
	let bulkBusy = $state(false);
	const selectable = $derived(flat.filter((e) => e.source === 'container').map((e) => e.id));
	// only what is on screen can be acted on: a filter change never leaves something selected out of sight
	const selected = $derived.by(() => { const can = new Set(selectable); return picked.filter((id) => can.has(id)); });
	const selectedSet = $derived(new Set(selected));
	const sealedSelected = $derived(all.filter((e) => e.ar && selectedSet.has(e.id)).length);

	function endSelecting() { addTags(); selecting = false; picked = []; anchor = ''; bulkTags = ''; }
	function toggleSelect(id: string, range: boolean) {
		selecting = true;
		const a = selectable.indexOf(anchor), b = selectable.indexOf(id);
		if (b < 0) return;
		if (range && a >= 0) picked = [...new Set([...selected, ...selectable.slice(Math.min(a, b), Math.max(a, b) + 1)])];
		else picked = selectedSet.has(id) ? selected.filter((x) => x !== id) : [...selected, id];
		anchor = id;
	}
	// tags save as they are entered (Enter, a comma, a tapped tag, leaving the selection): there is no save step
	function addTags(value = bulkTags) {
		const list = cleanTags(value.split(','));
		if (!list.length || !selected.length) return;
		bulkTags = '';
		for (const t of list) write(selected, t, 'add');
	}
	/** What the selection is tagged with, most common first: each comes off with one tap. */
	const selectedTags = $derived.by(() => {
		const n = new Map<string, number>();
		for (const e of all) if (selectedSet.has(e.id)) for (const t of e.tags) n.set(t, (n.get(t) ?? 0) + 1);
		return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	});
	/** Mark the selection a playlist (`mix`), a single, or back to automatic (by length). Exactly one mark at a time. */
	async function markKind(kind: 'mix' | 'single' | null) {
		if (!selected.length || bulkBusy) return;
		bulkBusy = true;
		const other = kind === 'mix' ? ['single'] : kind === 'single' ? ['mix'] : ['mix', 'single'];
		const r = await photoState.retag(selected, kind ? [kind] : [], other);
		bulkBusy = false;
		picked = r.failed;
		if (r.failed.length) toast.error(`${r.changed} updated, ${r.failed.length} failed: ${r.error}`);
		else toast.success(`${r.changed} updated`);
	}
	const bulkHints = $derived(selecting ? suggestEditTags(bulkTags, [...allTags, ...coll.hiddenByDefault.filter((t) => !allTags.some(([x]) => x === t)).map((t): [string, number] => [t, 0])]) : []);

	/** A click on a thumb or row. Ctrl/Cmd or Shift starts a selection without pressing "select" first. */
	function onItemClick(ev: MouseEvent, id: string) {
		if (longPressed) { longPressed = false; return; } // the click that follows a long press
		if (selecting || ev.ctrlKey || ev.metaKey || ev.shiftKey) toggleSelect(id, ev.shiftKey);
		else openId = id;
	}
	// A touch screen has no Ctrl: holding an item starts the selection.
	let pressTimer: ReturnType<typeof setTimeout> | undefined;
	let longPressed = false;
	let pressAt = { x: 0, y: 0 };
	function pressStart(ev: PointerEvent, id: string) {
		longPressed = false;
		clearTimeout(pressTimer);
		if (ev.pointerType !== 'touch') return;
		pressAt = { x: ev.clientX, y: ev.clientY };
		pressTimer = setTimeout(() => { longPressed = true; toggleSelect(id, false); }, 450);
	}
	function pressMove(ev: PointerEvent) {
		if (Math.hypot(ev.clientX - pressAt.x, ev.clientY - pressAt.y) > 10) clearTimeout(pressTimer);
	}
	const pressEnd = () => clearTimeout(pressTimer);

	// ── one-key marks: the open item, or else the selection ──
	const marks = $derived([...markKeys(coll.hiddenByDefault), ...(coll.kind === 'image' ? [{ key: 'd', tag: UNDATED_TAG }] : [])]);
	let editingOpen = $state(false);
	let pending = $state(0);
	let lastMark: { ids: string[]; tag: string; mode: 'add' | 'remove' } | null = null;
	// one write at a time: each builds on the record the previous one saved
	let writes: Promise<unknown> = Promise.resolve();

	function write(ids: string[], tag: string, mode: 'add' | 'remove', undoing = false) {
		pending++;
		writes = writes.then(async () => {
			// only the items this changes (read once earlier writes have landed), so undo restores what was there
			ids = all.filter((e) => ids.includes(e.id) && e.tags.includes(tag) === (mode === 'remove')).map((e) => e.id);
			if (!ids.length) { pending--; return; }
			const r = await photoState.retag(ids, mode === 'add' ? [tag] : [], mode === 'remove' ? [tag] : []);
			const done = ids.filter((id) => !r.failed.includes(id));
			if (!undoing) lastMark = { ids: done, tag, mode };
			if (r.failed.length) toast.error(`${r.changed} updated, ${r.failed.length} failed: ${r.error}`);
			else toast.success(`${mode === 'add' ? '+' : '−'} ${tag} · ${ids.length} ${ids.length === 1 ? coll.one : coll.many}${undoing ? ' (undone)' : ' · z to undo'}`);
			pending--;
		});
	}
	// ── the keyboard cursor over the grid is simply the focused thumbnail ──
	const cells = () => [...document.querySelectorAll<HTMLButtonElement>('.grid .cell:not(:disabled)')];
	const cursor = () => (document.activeElement instanceof HTMLElement && document.activeElement.matches('.grid .cell') ? (document.activeElement as HTMLButtonElement) : null);
	const focusCell = (el: HTMLElement) => { el.focus(); el.scrollIntoView({ block: 'nearest' }); };
	/** The neighbour in an arrow's direction. Rows are read off the screen, so month breaks and widths do not matter. */
	function neighbour(from: HTMLButtonElement, key: string): HTMLButtonElement | undefined {
		const list = cells(), at = list.indexOf(from);
		if (key === 'ArrowLeft') return list[at - 1];
		if (key === 'ArrowRight') return list[at + 1];
		const d = key === 'ArrowDown' ? 1 : -1;
		const here = from.getBoundingClientRect();
		let row: number | null = null, best: HTMLButtonElement | undefined, dist = Infinity;
		for (let i = at + d; i >= 0 && i < list.length; i += d) {
			const r = list[i].getBoundingClientRect();
			if (Math.abs(r.top - here.top) < 4) continue; // still on this row
			if (row === null) row = r.top;
			else if (Math.abs(r.top - row) >= 4) break;
			if (Math.abs(r.left - here.left) < dist) { dist = Math.abs(r.left - here.left); best = list[i]; }
		}
		return best;
	}
	function moveCursor(ev: KeyboardEvent) {
		const from = cursor();
		if (!from) {
			// up and down keep scrolling the page until there is a cursor; left or right puts one on screen
			if ((ev.target instanceof Element && ev.target.closest('button, a, [role="dialog"]')) || (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight')) return;
			const first = cells().find((c) => c.getBoundingClientRect().top >= 0);
			if (first) { ev.preventDefault(); focusCell(first); }
			return;
		}
		ev.preventDefault();
		const to = neighbour(from, ev.key);
		if (!to) return;
		focusCell(to);
		if (ev.shiftKey) {
			if (!selected.length) { anchor = ''; toggleSelect(from.dataset.id!, false); }
			toggleSelect(to.dataset.id!, true);
		}
	}
	// closing the viewer leaves the cursor on the item last looked at
	let viewed: string | null = null;
	$effect(() => {
		if (openId) { viewed = openId; return; }
		const id = viewed;
		viewed = null;
		if (id) tick().then(() => { const el = cells().find((c) => c.dataset.id === id); if (el) focusCell(el); });
	});

	function mark(tag: string) {
		const at = !openId && !selected.length ? cursor() : null;
		const ids = openId ? [openId] : at ? [at.dataset.id!] : selected;
		if (!ids.length) return;
		const items = all.filter((e) => ids.includes(e.id));
		if (items.some((e) => e.source !== 'container')) { toast.error('the sealed capsule is read-only'); return; }
		const mode = markMode(items.map((e) => e.tags), tag);
		// marking the open item out of sight moves on to its neighbour, so a run can be sorted by key alone
		if (openId && mode === 'add' && hidden.includes(tag) && !filter.include.includes(tag)) {
			const at = flat.findIndex((e) => e.id === openId);
			openId = (flat[at + 1] ?? flat[at - 1])?.id ?? null;
		}
		// the cursor steps off a thumbnail that is about to be hidden
		if (at && mode === 'add' && hidden.includes(tag) && !filter.include.includes(tag)) {
			const next = neighbour(at, 'ArrowRight') ?? neighbour(at, 'ArrowLeft');
			if (next) focusCell(next);
		}
		write(ids, tag, mode);
	}
	function undoMark() {
		const m = lastMark;
		if (!m?.ids.length) return;
		lastMark = null;
		write(m.ids, m.tag, m.mode === 'add' ? 'remove' : 'add', true);
	}
	function onKey(ev: KeyboardEvent) {
		if (!adminState.active || coll.kind !== 'image' || ev.defaultPrevented || editingOpen) return;
		const t = ev.target;
		if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
		const key = ev.key.toLowerCase();
		if (ev.ctrlKey || ev.metaKey) {
			if (key === 'a' && !openId && selectable.length) { ev.preventDefault(); selecting = true; picked = selectable; }
			else if (key === 'z') { ev.preventDefault(); undoMark(); }
			return;
		}
		if (ev.altKey) return;
		if (!openId && ev.key.startsWith('Arrow')) { moveCursor(ev); return; }
		if (ev.repeat) return;
		if (ev.key === ' ' && !openId) {
			const at = cursor();
			if (at) { ev.preventDefault(); toggleSelect(at.dataset.id!, ev.shiftKey); }
			return;
		}
		if (ev.key === 'Escape') { if (!openId && selecting) endSelecting(); return; }
		if (key === 'z') { undoMark(); return; }
		const m = marks.find((x) => x.key === key);
		if (m) { ev.preventDefault(); mark(m.tag); }
	}

	let resyncing = $state(false);
	async function updateSealed() {
		resyncing = true;
		const stale = photoState.staleSealed;
		try {
			const done = await resyncCapsule(stale, await browserDeps(coll, photoState));
			// anything not rewritten already matches the repo (the deployed site lags a push by minutes)
			photoState.applyResynced([...stale.map((e) => ({ ...e, ...done.find((d) => d.id === e.id) }))]);
			toast.success(done.length ? `sealed index updated: ${done.length}` : 'the sealed index was already up to date');
		} catch (err) { toast.error(err instanceof Error ? err.message : 'could not update the sealed index'); }
		finally { resyncing = false; }
	}

	const title = (e: { title: string; caption: string; orig: { name: string } }) => e.title || e.caption || e.orig.name;
	const loaded = $derived(!photoState.loading);
	const empty = $derived(loaded && all.length === 0);
	const uploadBlocked = $derived(photoState.loading ? 'loading…' : photoState.containerOk ? '' : photoState.containerError);
</script>

<svelte:window onkeydown={onKey} />

{#if adminState.active}
	<div class="page">
		<div class="inner" data-glass>
			<PhotoUploader {uploadQueue} {coll} disabledReason={uploadBlocked} prominent={empty} />

			<!-- a container problem is already stated inside the drop zone, so only the capsule's is shown here -->
			{#if photoState.capsuleError}<p class="status error">{photoState.capsuleError}</p>{/if}

			{#if photoState.loading}
				<Skeleton kind={coll.kind === 'audio' ? 'rows' : 'tiles'} count={coll.kind === 'audio' ? 12 : 24} label="loading {coll.many}" />
			{:else if all.length > 0}
				{#if coll.kind === 'audio'}
					<div class="chips modes" role="group" aria-label="show">
						{#each MODES as [value, label, n] (value)}
							<button class="chip {(filter.mode ?? '') === value ? 'include' : 'off'}" aria-pressed={(filter.mode ?? '') === value} onclick={() => (filter.mode = value)}>{label} <span class="n">{n}</span></button>
						{/each}
					</div>
				{/if}

				{#if coll.kind === 'audio' && collections.length}
					<div class="chips scroll" role="group" aria-label="collections">
						<span class="label">collections</span>
						{#each collections as [t, n] (t)}
							<button class="chip {tagState(t)}" onclick={() => cycleTag(t)}>{tagState(t) === 'exclude' ? '− ' : ''}{t} <span class="n">{n}</span></button>
						{/each}
					</div>
				{/if}

				<div class="bar">
					<div class="searchbox">
						<input class="search" type="search" placeholder="search {coll.many}, or type a tag…" bind:value={filter.text} aria-label="search {coll.many}"
							role="combobox" aria-expanded={suggestions.length > 0} aria-controls="tag-suggest" aria-autocomplete="list"
							aria-activedescendant={hi >= 0 ? 'tag-opt-' + hi : undefined} autocomplete="off"
							onfocus={() => (focused = true)} onblur={() => (focused = false)} oninput={() => (hi = -1)} onkeydown={onSearchKey} />
						{#if suggestions.length}
							<ul class="suggest" id="tag-suggest" role="listbox" aria-label="matching tags">
								{#each suggestions as [t, n], i (t)}
									<!-- mousedown, not click: the input must keep focus or the list closes before the click lands -->
									<li id={'tag-opt-' + i} role="option" aria-selected={i === hi} class:hi={i === hi}
										onmousedown={(ev) => { ev.preventDefault(); pick(t); }}>
										<span>{t}</span><span class="n">{n}</span>
									</li>
								{/each}
							</ul>
						{/if}
					</div>
					<button class="btn" class:on={panelOpen || activeCount > 0} onclick={() => (panelOpen = !panelOpen)} aria-expanded={panelOpen}>
						filters{activeCount ? ` · ${activeCount}` : ''}
					</button>
					{#if coll.kind === 'audio'}
						<select class="btn sel" bind:value={tsort} aria-label="sort by">
							<option value="artist">sort: artist</option><option value="title">sort: title</option><option value="album">sort: album</option>
							<option value="length">sort: longest</option><option value="added">sort: newest</option>
						</select>
						<select class="btn sel" bind:value={tgroup} aria-label="group by">
							<option value="">no grouping</option><option value="artist">group: artist</option><option value="album">group: album</option>
						</select>
					{:else}
						<button class="btn" onclick={() => (newestFirst = !newestFirst)} title="sort order">{newestFirst ? 'newest first' : 'oldest first'}</button>
					{/if}
					{#if coll.kind === 'image' || coll.kind === 'audio'}
						<button class="btn" class:on={selecting} aria-pressed={selecting} onclick={() => (selecting ? endSelecting() : (selecting = true))}>{selecting ? 'done' : 'select'}</button>
					{/if}
				</div>

				{#if coll.kind === 'image' && (videoCount || filter.media)}
					<div class="chips" role="group" aria-label="show">
						{#each MEDIA as [value, label, n] (value)}
							<button class="chip {filter.media === value ? 'include' : 'off'}" aria-pressed={filter.media === value} onclick={() => (filter.media = value)}>{label} <span class="n">{n}</span></button>
						{/each}
					</div>
				{/if}

				{#if photoState.staleSealed.length}
					<p class="dim">
						{photoState.staleSealed.length} sealed {photoState.staleSealed.length === 1 ? coll.one + ' has' : coll.many + ' have'} edits the sealed index doesn't.
						<button class="btn" onclick={updateSealed} disabled={resyncing}>{resyncing ? 'updating…' : 'update sealed index'}</button>
					</p>
				{/if}

				{#if activeTags.length}
					<div class="chips active" aria-label="active tags">
						{#each activeTags as { t, ex } (t)}
							<button class="chip {ex ? 'exclude' : 'include'}" onclick={() => (filter = dropTag(filter, t))} title="remove this tag from the search">
								{ex ? '− ' : ''}{t} <span class="x" aria-hidden="true">×</span>
							</button>
						{/each}
					</div>
				{/if}

				{#if panelOpen}
					<div class="panel">
						<p class="label">tags <span class="hint">tap: include · again: exclude · again: off</span></p>
						<div class="chips">
							{#each visibleTags as [t, n] (t)}
								<button class="chip {tagState(t)}" onclick={() => cycleTag(t)}>
									{tagState(t) === 'exclude' ? '− ' : ''}{t} <span class="n">{n}</span>
								</button>
							{/each}
							{#if tags.length > 24}
								<button class="chip more" onclick={() => (showAllTags = !showAllTags)}>{showAllTags ? 'fewer' : `+${tags.length - 24} more`}</button>
							{/if}
							{#if tags.length === 0}<span class="dim">no tags yet: open a {coll.one} and choose “edit details”</span>{/if}
						</div>

						{#if coll.hiddenByDefault.length}
							<p class="label">hidden <span class="hint">off until you switch them on</span></p>
							<div class="chips">
								{#each coll.hiddenByDefault as t (t)}
									<button class="chip {revealed.includes(t) ? 'include' : 'off'}" role="switch" aria-checked={revealed.includes(t)} onclick={() => toggleRevealed(t)}>
										show {t} <span class="n">{allTags.find(([x]) => x === t)?.[1] ?? 0}</span>
									</button>
								{/each}
							</div>
						{/if}

						{#if people.length}
							<p class="label">people</p>
							<div class="chips">
								{#each (coll.kind === 'audio' ? people.slice(0, 40) : people) as [p, n] (p)}
									<button class="chip {filter.people.includes(p) ? 'include' : 'off'}" onclick={() => togglePerson(p)}>{p} <span class="n">{n}</span></button>
								{/each}
							</div>
						{/if}

						<div class="row">
							{#if albums.length}
								<label>album
									<select bind:value={filter.album}>
										<option value="">any</option>
										{#each albums as [a, n] (a)}<option value={a}>{a} ({n})</option>{/each}
									</select>
								</label>
							{/if}
							<label>from
								<select bind:value={filter.from}>
									<option value="">any</option>
									{#each years as y (y)}<option value={y}>{y}</option>{/each}
								</select>
							</label>
							<label>to
								<select bind:value={filter.to}>
									<option value="">any</option>
									{#each years as y (y)}<option value={y}>{y}</option>{/each}
								</select>
							</label>
							<label class="check"><input type="checkbox" bind:checked={filter.favoritesOnly} /> favourites</label>
							<label class="check"><input type="checkbox" bind:checked={filter.undatedOnly} /> undated only</label>
							{#if isFiltering(filter) || revealed.length}<button class="btn" onclick={clearFilters}>clear all</button>{/if}
						</div>
					</div>
				{/if}

				{#if groups.length > 1 && coll.kind !== 'audio'}
					<nav class="years" aria-label="jump to year">
						{#each groups as g (g.key)}
							<button class="yr" onclick={() => jump(g.key)}>{g.label}<span class="n">{g.count}</span></button>
						{/each}
					</nav>
				{/if}

				{#if shown.length === 0}
					<p class="status">no matches.</p>
				{:else}
					{#each windowed as y (y.key)}
						<section id={'y-' + y.key} class="year">
							{#if y.label}<h2 class:flat={coll.kind === 'audio'}>{y.label} <span class="n">{y.count}</span>{#if coll.kind === 'audio'}<button class="gplay" onclick={() => playGroup(y.months.flatMap((m) => m.items))} aria-label={'play all by ' + y.label} title="play all">▶</button>{/if}</h2>{/if}
							{#each y.months as m (m.key)}
								{#if m.label}<h3>{m.label}{#if coll.kind === 'audio'}<button class="gplay" onclick={() => playGroup(m.items)} aria-label={'play ' + m.label} title="play in order">▶</button>{/if}</h3>{/if}
								{#if coll.kind === 'audio'}
									<ul class="tracks">
										{#each m.items as e (e.id)}
											<li class="track" class:now={player.current?.id === e.id} class:picked={selecting && selectedSet.has(e.id)}>
												<button class="tplay" onclick={() => (player.current?.id === e.id ? player.toggle() : player.play(flat, e.id, photoState.api))} disabled={e.source !== 'container'}
													aria-label={'play ' + title(e)}>{player.current?.id === e.id && player.playing ? '⏸' : '▶'}</button>
												<button class="tinfo" onclick={(ev) => (selecting ? toggleSelect(e.id, ev.shiftKey) : (openId = e.id))} aria-pressed={selecting ? selectedSet.has(e.id) : undefined} aria-label={selecting ? 'select ' + title(e) : 'details for ' + title(e)} disabled={selecting && e.source !== 'container'}>
													<span class="tt">{title(e)}{e.favorite ? ' ★' : ''}</span>
													<span class="ta">{e.people.join(', ')}</span>
													<span class="tb">{e.album}</span>
												</button>
												<span class="td">{e.durationSec ? stamp(e.durationSec) : ''}</span>
												<button class="tnext" onclick={() => player.enqueue(e, photoState.api)} disabled={e.source !== 'container'} aria-label={'add ' + title(e) + ' to queue'} title="add to queue">＋</button>
												<button class="tnext" onclick={() => player.queueNext(e, photoState.api)} disabled={e.source !== 'container'} aria-label={'play ' + title(e) + ' next'} title="play next">⤓</button>
											</li>
										{/each}
									</ul>
								{:else}
								<div class="grid">
									{#each m.items as e (e.id)}
										<button class="cell" data-id={e.id} class:picked={selecting && selectedSet.has(e.id)} disabled={selecting && e.source !== 'container'}
											aria-pressed={selecting ? selectedSet.has(e.id) : undefined} aria-label={title(e) + ', ' + describeDate(e)}
											onclick={(ev) => onItemClick(ev, e.id)}
											onpointerdown={(ev) => pressStart(ev, e.id)} onpointermove={pressMove} onpointerup={pressEnd} onpointercancel={pressEnd}
											oncontextmenu={(ev) => { if (longPressed) ev.preventDefault(); }}>
											<PhotoThumb {photoState} id={e.id} source={e.source ?? 'capsule'} alt={title(e)} />
											{#if isVideoName(e.orig.name)}<span class="vid" aria-hidden="true">▶{e.durationSec ? ' ' + stamp(e.durationSec) : ''}</span>{/if}
											{#if e.favorite}<span class="fav" aria-hidden="true">★</span>{/if}
											{#if e.ar}<span class="seal" title="sealed to Arweave" aria-hidden="true">◆</span>{/if}
										</button>
									{/each}
								</div>
								{/if}
							{/each}
						</section>
					{/each}
					{#if hasMore}<div class="more" bind:this={sentinel}>loading more…</div>{/if}
				{/if}

				{#if selecting}
					<div class="bulk" data-glass aria-label="tag selected" style:bottom={coll.kind === 'audio' && player.current ? '7.5rem' : null}>
						<div class="row">
							<span class="label">{selected.length} selected <span class="hint">ctrl-click, space or hold to pick · shift-click or shift+arrows for a range · ctrl+A all · esc done</span></span>
							<button class="btn" onclick={() => (picked = selectable)} disabled={bulkBusy}>all {selectable.length} shown</button>
							<button class="btn" onclick={() => (picked = [])} disabled={bulkBusy || !selected.length}>none</button>
						</div>
						<div class="row">
							<input class="search tagin" bind:value={bulkTags} oninput={() => bulkTags.endsWith(',') && addTags()} onkeydown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addTags(); } }} enterkeyhint="done" placeholder="add a tag, then enter" aria-label="tag to add" autocomplete="off" />
							<button class="btn" onclick={() => addTags()} disabled={!selected.length || !bulkTags.trim()}>add</button>
							{#if bulkBusy || pending}<span class="dim">saving…</span>{/if}
						</div>
						{#if marks.length}
							<div class="row">
								<span class="label">mark <span class="hint">press the letter</span></span>
								{#each marks as m (m.tag)}
									<button class="btn" onclick={() => mark(m.tag)} disabled={!selected.length}><kbd>{m.key}</kbd> {m.tag}</button>
								{/each}
							</div>
						{/if}
						{#if coll.kind === 'audio'}
							<div class="row">
								<span class="label">mark as</span>
								<button class="btn" onclick={() => markKind('mix')} disabled={bulkBusy || !selected.length}>playlist</button>
								<button class="btn" onclick={() => markKind('single')} disabled={bulkBusy || !selected.length}>single</button>
								<button class="btn" onclick={() => markKind(null)} disabled={bulkBusy || !selected.length}>auto</button>
							</div>
						{/if}
						{#if selectedTags.length}
							<div class="chips" aria-label="tags on the selection">
								<span class="label">on these <span class="hint">tap to remove</span></span>
								{#each selectedTags as [t, n] (t)}<button class="chip" onclick={() => write(selected, t, 'remove')}>{t}{n < selected.length ? ` ${n}/${selected.length}` : ''} ×</button>{/each}
							</div>
						{/if}
						{#if bulkHints.length}
							<div class="chips">
								{#each bulkHints as [t] (t)}<button class="chip" onclick={() => addTags(t)} disabled={!selected.length}>+ {t}</button>{/each}
							</div>
						{/if}
						{#if sealedSelected}<p class="dim">{sealedSelected} already sealed: after tagging, use “update sealed index”.</p>{/if}
					</div>
				{/if}

				<p class="count">{shown.length}{shown.length !== pool.length ? ` of ${pool.length}` : ''} {coll.many}</p>
			{/if}
		</div>
	</div>

	<PhotoLightbox {photoState} {coll} knownTags={allTags} {flat} bind:openId bind:editing={editingOpen} {marks} onMark={mark} onTag={includeTag} />
{:else if !adminState.initialized}
	<div class="page"><div class="inner" data-glass><Skeleton kind={coll.kind === 'audio' ? 'rows' : 'tiles'} count={coll.kind === 'audio' ? 12 : 24} label="loading {coll.many}" /></div></div>
{/if}

<style>
	.page { min-height: 100vh; padding-top: 4rem; }
	.inner {
		position: relative; z-index: 1;
		max-width: 1100px; margin: 0 auto; padding: 2rem 1.25rem 5rem;
		background: var(--glass-bg);
		backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur);
		border: 1px solid var(--glass-border);
		will-change: background, border-color;
	}
	.status { font-family: var(--font-ui); font-size: 0.7rem; letter-spacing: 0.08em; color: var(--clr-text); }
	.status.error { color: var(--clr-danger); }
	.dim { font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.06em; color: var(--clr-text); opacity: 0.6; }

	.bar { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; margin-bottom: 1rem; }
	.searchbox { position: relative; flex: 1 1 14rem; min-width: 0; }
	.search {
		width: 100%; box-sizing: border-box;
		background: rgba(var(--ui-rgb), 0.06); border: 1px solid var(--glass-border); border-radius: 3px;
		padding: 0.55rem 0.75rem; font-family: var(--font-ui); font-size: 0.8rem; letter-spacing: 0.04em;
		color: var(--clr-text); outline: none;
	}
	.search::placeholder { color: var(--clr-text); opacity: 0.45; }
	.suggest {
		position: absolute; left: 0; right: 0; top: calc(100% + 2px); z-index: 5; margin: 0; padding: 0.2rem 0; list-style: none;
		background: var(--glass-bg); backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur);
		border: 1px solid var(--glass-border); border-radius: 3px; max-height: 16rem; overflow-y: auto;
	}
	.suggest li {
		display: flex; justify-content: space-between; gap: 1rem; cursor: pointer; min-height: 2.2rem; align-items: center;
		padding: 0.3rem 0.75rem; font-family: var(--font-ui); font-size: 0.74rem; letter-spacing: 0.04em; color: var(--clr-text);
	}
	.suggest li.hi, .suggest li:hover { background: rgba(var(--ui-rgb), 0.14); }
	.chips.active { margin: -0.4rem 0 1rem; }
	.chip .x { opacity: 0.6; margin-left: 0.25rem; }
	.btn {
		background: none; border: 1px solid var(--glass-border); border-radius: 3px; cursor: pointer;
		padding: 0.55rem 0.8rem; min-height: 2.5rem;
		font-family: var(--font-ui); font-size: 0.66rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--clr-text);
	}
	.btn.on { background: rgba(var(--ui-rgb), 0.12); }

	.panel { border: 1px solid var(--glass-border); border-radius: 3px; padding: 0.9rem; margin-bottom: 1.25rem; background: rgba(var(--ui-rgb), 0.04); }
	.label { font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--clr-text); margin: 0.2rem 0 0.4rem; }
	.hint { opacity: 0.55; text-transform: none; letter-spacing: 0.04em; margin-left: 0.5rem; }
	.chips { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.7rem; }
	.chip {
		border: 1px solid var(--glass-border); background: none; border-radius: 2px; cursor: pointer;
		padding: 0.4rem 0.65rem; min-height: 2.2rem;
		font-family: var(--font-ui); font-size: 0.66rem; letter-spacing: 0.06em; color: var(--clr-text);
	}
	.chip.include { background: rgba(var(--ui-rgb), 0.18); border-color: currentColor; }
	.chip.exclude { text-decoration: line-through; opacity: 0.7; border-style: dashed; }
	.chip.more { opacity: 0.6; }
	.n { opacity: 0.5; margin-left: 0.2rem; font-size: 0.9em; }
	.row { display: flex; flex-wrap: wrap; gap: 0.8rem; align-items: center; }
	.row label { font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--clr-text); display: flex; align-items: center; gap: 0.4rem; }
	.row select { background: rgba(var(--ui-rgb), 0.06); border: 1px solid var(--glass-border); color: var(--clr-text); padding: 0.4rem; border-radius: 3px; font-family: var(--font-ui); font-size: 0.75rem; }
	.row .check { gap: 0.35rem; cursor: pointer; min-height: 2.2rem; }

	.years { display: flex; flex-wrap: wrap; gap: 0.3rem; margin-bottom: 1.5rem; }
	.yr { background: none; border: 1px solid var(--glass-border); border-radius: 2px; cursor: pointer; padding: 0.3rem 0.55rem; font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.08em; color: var(--clr-text); }

	.year { content-visibility: auto; contain-intrinsic-size: auto 600px; margin-bottom: 1.5rem; scroll-margin-top: 0.5rem; }
	h2 { font-family: var(--font-ui); font-weight: 500; font-size: 1.1rem; letter-spacing: 0.04em; color: var(--clr-text); margin: 1.2rem 0 0.2rem; }
	h3 { font-family: var(--font-ui); font-weight: 400; font-size: 0.66rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--clr-text); opacity: 0.7; margin: 0.9rem 0 0.4rem; }
	.tracks { list-style: none; margin: 0; padding: 0; }
	.track { display: flex; align-items: center; gap: 0.4rem; border-bottom: 1px solid var(--glass-border); }
	.track.picked { background: rgba(var(--ui-rgb), .18); }
	.track.now .tt { text-decoration: underline; }
	.track button { background: none; border: 0; color: var(--clr-text); cursor: pointer; font-family: var(--font-ui); min-height: 2.75rem; }
	.track button:disabled { opacity: 0.3; cursor: default; }
	.tplay, .tnext { min-width: 2.25rem; font-size: .9rem; min-height: 2.25rem; }
	.track button { min-height: 2.25rem; }
	/* one line per track: title | artist | album (the way desktop players do it); two lines on a phone */
	.tinfo { flex: 1; min-width: 0; text-align: left; display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1.2fr) minmax(0, 1.2fr); gap: .8rem; align-items: center; padding: 0; }
	.tt { font-size: 0.86rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.ta, .tb { font-size: 0.74rem; opacity: 0.65; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	@media (max-width: 640px) {
		.tinfo { grid-template-columns: minmax(0, 1fr); gap: 0; padding: .15rem 0; }
		.tb { display: none; }
		.track button { min-height: 2.5rem; }
	}
	h2.flat { font-size: .95rem; margin: .9rem 0 .1rem; }
	.sel { appearance: auto; }
	.td { font-size: 0.72rem; opacity: 0.7; font-variant-numeric: tabular-nums; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 4px; }
	.vid { position: absolute; left: 4px; bottom: 4px; padding: 0.05rem 0.3rem; border-radius: 2px; background: rgba(0, 0, 0, 0.65); color: #fff; font-size: 0.62rem; }
	.cell { position: relative; padding: 0; border: 0; background: none; cursor: pointer; display: block; }
	.cell:disabled { opacity: 0.35; cursor: default; }
	.cell:focus-visible { outline: 3px dashed var(--clr-text); outline-offset: 1px; }
	.cell.picked { outline: 3px solid var(--clr-text); outline-offset: -3px; }
	.cell.picked::after { content: '✓'; position: absolute; left: 6px; top: 4px; color: #fff; text-shadow: 0 0 4px #000; }
	.bulk { position: sticky; bottom: 0.5rem; max-height: 50vh; overflow-y: auto; z-index: 4; border: 1px solid var(--glass-border); border-radius: 3px; padding: 0.7rem; margin-bottom: 1rem; background: var(--glass-bg); backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur); display: flex; flex-direction: column; gap: 0.5rem; }
	.bulk .chips { margin: 0; }
	kbd { font-family: inherit; border: 1px solid var(--glass-border); border-radius: 2px; padding: 0 0.3rem; margin-right: 0.2rem; }
	.cell { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
	.tagin { flex: 1 1 10rem; width: auto; min-width: 0; }
	.fav { position: absolute; right: 6px; top: 4px; color: #fff; text-shadow: 0 0 4px rgba(0, 0, 0, 0.8); font-size: 0.9rem; }
	.seal { position: absolute; left: 6px; bottom: 4px; color: #fff; text-shadow: 0 0 4px rgba(0, 0, 0, 0.9); font-size: 0.7rem; }
	.more { text-align: center; font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.1em; color: var(--clr-text); opacity: 0.5; padding: 2rem 0; }
	.count { font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.1em; color: var(--clr-text); opacity: 0.6; margin-top: 2rem; }
	.gplay { margin-left: .6rem; background: none; border: 1px solid rgba(var(--ui-rgb), .35); color: inherit; border-radius: 999px; min-width: 2rem; min-height: 2rem; font-size: .8rem; cursor: pointer; vertical-align: middle; }
	.chips.scroll { flex-wrap: nowrap; overflow-x: auto; padding-bottom: .25rem; scrollbar-width: thin; }
	.chips.scroll .chip, .chips.scroll .label { flex: none; }
	.chips.modes { margin-bottom: .5rem; }
</style>
