<script lang="ts">
	import { goto } from '$app/navigation';
	import { tick, untrack } from 'svelte';
	import { adminState } from '$lib/admin/state.svelte';
	import { archiveState } from '$lib/admin/archive.svelte';
	import type { PhotoState } from '$lib/photos/photoState.svelte';
	import type { Collection } from '$lib/photos/collections';
	import PhotoThumb from '$lib/components/PhotoThumb.svelte';
	import PhotoUploader from '$lib/components/PhotoUploader.svelte';
	import PhotoLightbox from '$lib/components/PhotoLightbox.svelte';
	import { player } from '$lib/music/player.svelte';
	import { stamp } from '$lib/music/queueLogic';
	import {
		emptyFilter, filterEntries, groupTimeline, countBy, nextTagState, isFiltering, limitGroups, photosThrough,
		suggestTags, pickTag, dropTag, describeDate, yearOf, type Filter, type TagState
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
	let panelOpen = $state(false);
	let showAllTags = $state(false);

	const all = $derived(photoState.entries);
	const shown = $derived(filterEntries(all, filter, coll.hiddenByDefault));
	const groups = $derived(groupTimeline(shown, newestFirst));
	const tags = $derived(countBy(all, (e) => e.tags));
	const people = $derived(countBy(all, (e) => e.people));
	const albums = $derived(countBy(all, (e) => (e.album ? [e.album] : [])));
	const years = $derived([...new Set(all.map(yearOf).filter((y): y is string => !!y))].sort());
	const visibleTags = $derived(showAllTags ? tags : tags.slice(0, 24));
	const activeCount = $derived(
		filter.include.length + filter.exclude.length + filter.people.length + (filter.album ? 1 : 0) + (filter.from ? 1 : 0) +
		(filter.to ? 1 : 0) + (filter.favoritesOnly ? 1 : 0) + (filter.undatedOnly ? 1 : 0)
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
	const clearFilters = () => (filter = emptyFilter());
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
	const CHUNK = 160;
	let renderCount = $state(CHUNK);
	const windowed = $derived(limitGroups(groups, renderCount));
	const hasMore = $derived(renderCount < shown.length);
	let sentinel = $state<HTMLElement | undefined>();

	// A new filter or sort starts from the top; an upload arriving must not yank the window shut.
	$effect(() => {
		void JSON.stringify(filter); void newestFirst;
		untrack(() => (renderCount = CHUNK));
	});
	$effect(() => {
		if (!sentinel || !hasMore) return;
		const io = new IntersectionObserver(([hit]) => { if (hit.isIntersecting) renderCount += CHUNK; }, { rootMargin: '1500px' });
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
	const flat = $derived(groups.flatMap((y) => y.months.flatMap((m) => m.items)));
	let openId = $state<string | null>(null);

	const title = (e: { title: string; caption: string; orig: { name: string } }) => e.title || e.caption || e.orig.name;
	const loaded = $derived(!photoState.loading);
	const empty = $derived(loaded && all.length === 0);
	const uploadBlocked = $derived(photoState.loading ? 'loading…' : photoState.containerOk ? '' : photoState.containerError);
</script>

{#if adminState.active}
	<div class="page">
		<div class="inner" data-glass>
			<PhotoUploader {uploadQueue} {coll} disabledReason={uploadBlocked} prominent={empty} />

			<!-- a container problem is already stated inside the drop zone, so only the capsule's is shown here -->
			{#if photoState.capsuleError}<p class="status error">{photoState.capsuleError}</p>{/if}

			{#if photoState.loading}
				<p class="status">loading…</p>
			{:else if all.length > 0}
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
					<button class="btn" onclick={() => (newestFirst = !newestFirst)} title="sort order">{newestFirst ? 'newest first' : 'oldest first'}</button>
				</div>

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

						{#if people.length}
							<p class="label">people</p>
							<div class="chips">
								{#each people as [p, n] (p)}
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
							{#if isFiltering(filter)}<button class="btn" onclick={clearFilters}>clear all</button>{/if}
						</div>
					</div>
				{/if}

				{#if groups.length > 1}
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
							<h2>{y.label} <span class="n">{y.count}</span></h2>
							{#each y.months as m (m.key)}
								<h3>{m.label}</h3>
								{#if coll.kind === 'audio'}
									<ul class="tracks">
										{#each m.items as e (e.id)}
											<li class="track" class:now={player.current?.id === e.id}>
												<button class="tplay" onclick={() => player.play(flat, e.id, photoState.api)} disabled={e.source !== 'container'}
													aria-label={'play ' + title(e)}>{player.current?.id === e.id && player.playing ? '⏸' : '▶'}</button>
												<button class="tinfo" onclick={() => (openId = e.id)} aria-label={'details for ' + title(e)}>
													<span class="tt">{title(e)}{e.favorite ? ' ★' : ''}</span>
													<span class="ts">{e.people.join(', ')}{e.people.length && e.album ? ' · ' : ''}{e.album}</span>
												</button>
												<span class="td">{e.durationSec ? stamp(e.durationSec) : ''}</span>
												<button class="tnext" onclick={() => player.queueNext(e, photoState.api)} disabled={e.source !== 'container'} aria-label={'play ' + title(e) + ' next'} title="play next">⤓</button>
											</li>
										{/each}
									</ul>
								{:else}
								<div class="grid">
									{#each m.items as e (e.id)}
										<button class="cell" onclick={() => (openId = e.id)} aria-label={title(e) + ', ' + describeDate(e)}>
											<PhotoThumb {photoState} id={e.id} source={e.source ?? 'capsule'} alt={title(e)} />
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

				<p class="count">{shown.length}{shown.length !== all.length ? ` of ${all.length}` : ''} {coll.many}</p>
			{/if}
		</div>
	</div>

	<PhotoLightbox {photoState} {coll} knownTags={tags} {flat} bind:openId onTag={includeTag} />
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

	.year { content-visibility: auto; contain-intrinsic-size: auto 600px; margin-bottom: 1.5rem; scroll-margin-top: 4.5rem; }
	h2 { font-family: var(--font-ui); font-weight: 500; font-size: 1.1rem; letter-spacing: 0.04em; color: var(--clr-text); margin: 1.2rem 0 0.2rem; }
	h3 { font-family: var(--font-ui); font-weight: 400; font-size: 0.66rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--clr-text); opacity: 0.7; margin: 0.9rem 0 0.4rem; }
	.tracks { list-style: none; margin: 0; padding: 0; }
	.track { display: flex; align-items: center; gap: 0.4rem; border-bottom: 1px solid var(--glass-border); }
	.track.now .tt { text-decoration: underline; }
	.track button { background: none; border: 0; color: var(--clr-text); cursor: pointer; font-family: var(--font-ui); min-height: 2.75rem; }
	.track button:disabled { opacity: 0.3; cursor: default; }
	.tplay, .tnext { min-width: 2.75rem; font-size: 1rem; }
	.tinfo { flex: 1; min-width: 0; text-align: left; display: flex; flex-direction: column; justify-content: center; padding: 0.2rem 0; }
	.tt { font-size: 0.9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.ts { font-size: 0.7rem; opacity: 0.65; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.td { font-size: 0.72rem; opacity: 0.7; font-variant-numeric: tabular-nums; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 4px; }
	.cell { position: relative; padding: 0; border: 0; background: none; cursor: pointer; display: block; }
	.fav { position: absolute; right: 6px; top: 4px; color: #fff; text-shadow: 0 0 4px rgba(0, 0, 0, 0.8); font-size: 0.9rem; }
	.seal { position: absolute; left: 6px; bottom: 4px; color: #fff; text-shadow: 0 0 4px rgba(0, 0, 0, 0.9); font-size: 0.7rem; }
	.more { text-align: center; font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.1em; color: var(--clr-text); opacity: 0.5; padding: 2rem 0; }
	.count { font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.1em; color: var(--clr-text); opacity: 0.6; margin-top: 2rem; }
</style>
