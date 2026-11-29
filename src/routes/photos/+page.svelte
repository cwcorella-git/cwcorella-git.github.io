<script lang="ts">
	import { goto } from '$app/navigation';
	import { adminState } from '$lib/admin/state.svelte';
	import { archiveState } from '$lib/admin/archive.svelte';
	import { toast } from '$lib/admin/toast.svelte';
	import { photoState } from '$lib/photos/photoState.svelte';
	import PhotoThumb from '$lib/components/PhotoThumb.svelte';
	import {
		emptyFilter, filterEntries, groupTimeline, countBy, nextTagState, isFiltering, describeDate, formatBytes,
		SOURCE_LABEL, yearOf, type Filter, type PhotoEntry, type TagState
	} from '$lib/photos/photosLogic';

	// Admin only, like /library. Wait for session rehydration before bouncing.
	$effect(() => {
		if (adminState.initialized && !adminState.active && !archiveState.mode) goto('/');
	});
	$effect(() => {
		if (adminState.active && photoState.status === 'idle') photoState.load();
	});

	// ── filters ───────────────────────────────────────────────────────────
	let filter = $state<Filter>(emptyFilter());
	let newestFirst = $state(true);
	let panelOpen = $state(false);
	let showAllTags = $state(false);

	const all = $derived(photoState.entries);
	const shown = $derived(filterEntries(all, filter));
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

	function jump(key: string) {
		document.getElementById('y-' + key)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	// ── lightbox ──────────────────────────────────────────────────────────
	// The lightbox walks the filtered list in timeline order, not the raw index order.
	const flat = $derived(groups.flatMap((y) => y.months.flatMap((m) => m.items)));
	let openId = $state<string | null>(null);
	const openIndex = $derived(openId ? flat.findIndex((e) => e.id === openId) : -1);
	const current = $derived<PhotoEntry | null>(openIndex >= 0 ? flat[openIndex] : null);

	let fullUrl = $state('');
	let fullState = $state<'idle' | 'loading' | 'error'>('idle');
	let fullError = $state('');
	let ctl: AbortController | null = null;
	let heldUrl = ''; // plain (not $state): the effect below must not depend on what it writes
	let thumbUrl = $state('');

	$effect(() => {
		const e = current;
		ctl?.abort();
		if (heldUrl) { URL.revokeObjectURL(heldUrl); heldUrl = ''; }
		fullUrl = '';
		thumbUrl = '';
		if (!e) { fullState = 'idle'; return; }
		photoState.thumb(e.id).then((u) => { if (current?.id === e.id) thumbUrl = u; }).catch(() => {});
		fullState = 'loading'; fullError = '';
		const mine = (ctl = new AbortController());
		photoState.display(e, mine.signal).then(
			(u) => { if (mine.signal.aborted) URL.revokeObjectURL(u); else { heldUrl = u; fullUrl = u; fullState = 'idle'; } },
			(err) => { if (!mine.signal.aborted) { fullState = 'error'; fullError = err instanceof Error ? err.message : String(err); } }
		);
		return () => mine.abort();
	});

	function step(d: number) {
		if (openIndex < 0) return;
		const n = flat[openIndex + d];
		if (n) openId = n.id;
	}
	function onKey(ev: KeyboardEvent) {
		if (!openId) return;
		if (ev.key === 'Escape') openId = null;
		else if (ev.key === 'ArrowRight') step(1);
		else if (ev.key === 'ArrowLeft') step(-1);
	}

	let downloading = $state(false);
	async function downloadOriginal(e: PhotoEntry) {
		downloading = true;
		try {
			const bytes = await photoState.original(e);
			const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
			const a = document.createElement('a');
			a.href = url; a.download = e.orig.name; a.click();
			setTimeout(() => URL.revokeObjectURL(url), 10_000);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : 'download failed');
		} finally { downloading = false; }
	}

	const cameraText = (e: PhotoEntry) => [e.camera?.make, e.camera?.model, e.camera?.lens].filter(Boolean).join(' · ');
	const title = (e: PhotoEntry) => e.title || e.caption || e.orig.name;
</script>

<svelte:window onkeydown={onKey} />

{#if adminState.active}
	<div class="page">
		<div class="inner" data-glass>
			{#if photoState.status === 'error'}
				<p class="status error">{photoState.error}</p>
			{:else if photoState.status === 'idle' || photoState.status === 'loading'}
				<p class="status">decrypting index…</p>
			{:else if photoState.status === 'empty'}
				<p class="status">no photos in the capsule yet.</p>
				<p class="dim">promote some from the local library: <code>scripts/photos/promote.mjs promote</code></p>
			{:else}
				<div class="bar">
					<input class="search" type="search" placeholder="search titles, notes, places, people, tags…" bind:value={filter.text} aria-label="search photos" />
					<button class="btn" class:on={panelOpen || activeCount > 0} onclick={() => (panelOpen = !panelOpen)} aria-expanded={panelOpen}>
						filters{activeCount ? ` · ${activeCount}` : ''}
					</button>
					<button class="btn" onclick={() => (newestFirst = !newestFirst)} title="sort order">{newestFirst ? 'newest first' : 'oldest first'}</button>
				</div>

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
							{#if tags.length === 0}<span class="dim">no tags yet</span>{/if}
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

				{#if years.length > 1}
					<nav class="years" aria-label="jump to year">
						{#each groups as g (g.key)}
							<button class="yr" onclick={() => jump(g.key)}>{g.label}<span class="n">{g.count}</span></button>
						{/each}
					</nav>
				{/if}

				{#if shown.length === 0}
					<p class="status">no matches.</p>
				{:else}
					{#each groups as y (y.key)}
						<section id={'y-' + y.key} class="year">
							<h2>{y.label} <span class="n">{y.count}</span></h2>
							{#each y.months as m (m.key)}
								<h3>{m.label}</h3>
								<div class="grid">
									{#each m.items as e (e.id)}
										<button class="cell" onclick={() => (openId = e.id)} aria-label={title(e) + ', ' + describeDate(e)}>
											<PhotoThumb id={e.id} alt={title(e)} />
											{#if e.favorite}<span class="fav" aria-hidden="true">★</span>{/if}
										</button>
									{/each}
								</div>
							{/each}
						</section>
					{/each}
				{/if}

				<p class="count">{shown.length}{shown.length !== all.length ? ` of ${all.length}` : ''} photos</p>
			{/if}
		</div>
	</div>

	{#if current}
		<div class="lb" role="dialog" aria-modal="true" aria-label="photo">
			<div class="lb-top">
				<button class="lb-btn" onclick={() => (openId = null)} aria-label="close">✕</button>
				<span class="lb-pos">{openIndex + 1} / {flat.length}</span>
				<span class="lb-sp"></span>
				<button class="lb-btn" onclick={() => step(-1)} disabled={openIndex <= 0} aria-label="previous">‹</button>
				<button class="lb-btn" onclick={() => step(1)} disabled={openIndex >= flat.length - 1} aria-label="next">›</button>
			</div>
			<div class="lb-body">
				<div class="lb-img">
					{#if fullUrl}
						<img src={fullUrl} alt={title(current)} />
					{:else if thumbUrl}
						<img src={thumbUrl} alt={title(current)} class="blur" />
					{/if}
					{#if fullState === 'loading'}<p class="lb-note">loading full copy from Arweave…</p>{/if}
					{#if fullState === 'error'}<p class="lb-note err">full copy unavailable: {fullError}</p>{/if}
				</div>
				<aside class="lb-info">
					<h2>{title(current)}</h2>
					<p class="when">{describeDate(current)} <span class="src">{SOURCE_LABEL[current.dateSource]}{current.precision && current.precision !== 'exact' ? ` · ${current.precision} precision` : ''}</span></p>
					{#if current.caption && current.title}<p class="caption">{current.caption}</p>{/if}
					{#if current.note}<p class="note">{current.note}</p>{/if}
					{#if current.place}<p class="kv"><b>place</b> {current.place}</p>{/if}
					{#if current.people.length}<p class="kv"><b>people</b> {current.people.join(', ')}</p>{/if}
					{#if current.album}<p class="kv"><b>album</b> {current.album}</p>{/if}
					{#if current.author}<p class="kv"><b>by</b> {current.author}</p>{/if}
					{#if current.sourceUrl}<p class="kv"><b>source</b> <a href={current.sourceUrl} target="_blank" rel="noopener noreferrer">{current.sourceUrl}</a></p>{/if}
					{#if current.tags.length}
						<div class="chips">
							{#each current.tags as t (t)}
								<button class="chip off" onclick={() => { filter.include = [...new Set([...filter.include, t])]; filter.exclude = filter.exclude.filter((x) => x !== t); openId = null; }}>{t}</button>
							{/each}
						</div>
					{/if}
					{#if cameraText(current)}<p class="kv"><b>camera</b> {cameraText(current)}</p>{/if}
					<p class="kv"><b>original</b> {current.orig.name}{current.orig.width ? ` · ${current.orig.width}×${current.orig.height}` : ''} · {formatBytes(current.orig.bytes)}</p>
					{#if current.gps}<p class="kv"><b>gps</b> {current.gps.lat}, {current.gps.lon}</p>{/if}
					<p class="kv ids"><b>arweave</b> original <code>{current.ar.original}</code><br />display <code>{current.ar.display}</code></p>
					<button class="btn dl" onclick={() => downloadOriginal(current)} disabled={downloading}>{downloading ? 'decrypting original…' : 'download original'}</button>
				</aside>
			</div>
		</div>
	{/if}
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
	code { font-size: 0.9em; word-break: break-all; }

	.bar { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; margin-bottom: 1rem; }
	.search {
		flex: 1 1 14rem; min-width: 0;
		background: rgba(var(--ui-rgb), 0.06); border: 1px solid var(--glass-border); border-radius: 3px;
		padding: 0.55rem 0.75rem; font-family: var(--font-ui); font-size: 0.8rem; letter-spacing: 0.04em;
		color: var(--clr-text); outline: none;
	}
	.search::placeholder { color: var(--clr-text); opacity: 0.45; }
	.btn {
		background: none; border: 1px solid var(--glass-border); border-radius: 3px; cursor: pointer;
		padding: 0.55rem 0.8rem; min-height: 2.5rem;
		font-family: var(--font-ui); font-size: 0.66rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--clr-text);
	}
	.btn.on { background: rgba(var(--ui-rgb), 0.12); }
	.btn:disabled { opacity: 0.5; cursor: default; }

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
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 4px; }
	.cell { position: relative; padding: 0; border: 0; background: none; cursor: pointer; display: block; }
	.fav { position: absolute; right: 6px; top: 4px; color: #fff; text-shadow: 0 0 4px rgba(0, 0, 0, 0.8); font-size: 0.9rem; }
	.count { font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.1em; color: var(--clr-text); opacity: 0.6; margin-top: 2rem; }

	/* lightbox: its own dark surface, independent of the sky */
	.lb { position: fixed; inset: 0; z-index: 500; background: rgba(8, 8, 10, 0.985); color: #eee; display: flex; flex-direction: column; font-family: var(--font-ui); }
	.lb-top { display: flex; align-items: center; gap: 0.5rem; padding: 0.5rem 0.75rem; }
	.lb-sp { flex: 1; }
	.lb-pos { font-size: 0.7rem; letter-spacing: 0.1em; opacity: 0.7; }
	.lb-btn { background: none; border: 1px solid rgba(255, 255, 255, 0.25); color: #eee; width: 2.75rem; height: 2.75rem; font-size: 1.2rem; border-radius: 3px; cursor: pointer; }
	.lb-btn:disabled { opacity: 0.3; cursor: default; }
	.lb-body { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; }
	.lb-img { flex: 0 0 auto; min-height: 45vh; display: grid; place-items: center; padding: 0 0.5rem; position: relative; }
	.lb-img img { max-width: 100%; max-height: 70vh; object-fit: contain; }
	.lb-img img.blur { filter: blur(2px); opacity: 0.85; }
	.lb-note { position: absolute; bottom: 0.3rem; font-size: 0.64rem; letter-spacing: 0.08em; opacity: 0.7; margin: 0; }
	.lb-note.err { color: #f0a0a0; opacity: 1; max-width: 90%; text-align: center; }
	.lb-info { padding: 1rem 1.25rem 3rem; max-width: 46rem; width: 100%; margin: 0 auto; box-sizing: border-box; }
	.lb-info h2 { color: #fff; font-size: 1.1rem; margin: 0 0 0.2rem; }
	.when { margin: 0 0 0.8rem; font-size: 0.85rem; }
	.src { opacity: 0.55; font-size: 0.7rem; letter-spacing: 0.04em; margin-left: 0.4rem; }
	.caption { font-style: italic; opacity: 0.85; }
	.note { white-space: pre-wrap; line-height: 1.55; font-size: 0.85rem; }
	.kv { font-size: 0.74rem; letter-spacing: 0.03em; margin: 0.3rem 0; opacity: 0.88; }
	.kv b { text-transform: uppercase; font-size: 0.6rem; letter-spacing: 0.12em; opacity: 0.55; margin-right: 0.4rem; font-weight: 500; }
	.kv a { color: #bcd; }
	.ids { opacity: 0.6; }
	.lb .chip { color: #eee; border-color: rgba(255, 255, 255, 0.3); }
	.lb .btn { color: #eee; border-color: rgba(255, 255, 255, 0.3); }
	.dl { margin-top: 1rem; }

	@media (min-width: 900px) {
		.lb-body { flex-direction: row; overflow: hidden; }
		.lb-img { flex: 1 1 62%; min-height: 0; }
		.lb-img img { max-height: calc(100vh - 5rem); }
		.lb-info { flex: 0 0 min(30rem, 38%); overflow-y: auto; margin: 0; }
	}
</style>
