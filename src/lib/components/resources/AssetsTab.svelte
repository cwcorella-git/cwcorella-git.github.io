<script lang="ts">
	import { goto } from '$app/navigation';
	import {
		NO_FILTER, MAX_COMPARE, matchesAsset, sortAssets, facet, licenseLabel, assetsHref, toggleCompare,
		STATE_LABELS, typeGroup, sortByPriority, compareTable, toMarkdown, toCsv, parseUrl,
		type AssetIndex, type AssetDetail, type AssetRow, type AssetsUrl
	} from '$lib/assetsLogic';
	import AssetImage from './AssetImage.svelte';
	import AssetDetails from './AssetDetails.svelte';
	import PlanView from './PlanView.svelte';
	import FamiliesView from './FamiliesView.svelte';
	import { openPrivate, type PrivateData } from '$lib/privateAssets';
	import { applyEdits, applyPatch, loadEdits, saveEdit, type Edits, type Patch } from '$lib/assetEdits';
	import { download } from '$lib/download';
	import { adminState } from '$lib/admin/state.svelte';
	import { toast } from '$lib/admin/toast.svelte';
	import { loadHidden, saveHidden, withHidden } from '$lib/hiddenAssets';

	let { url }: { url: AssetsUrl } = $props();

	let data = $state.raw<AssetIndex | null>(null);
	let details = $state.raw<Record<string, AssetDetail> | null>(null);
	let failed = $state(false);
	let filter = $state({ ...NO_FILTER });
	let sort = $state<'name' | 'rating' | 'priority'>('name');
	let project = $state('');
	let mark = $state('');
	const STEP = 60;
	let limit = $state(STEP);

	async function load<T>(file: string): Promise<T | null> {
		try {
			const res = await fetch(`/resources/${file}`);
			if (!res.ok) throw new Error(String(res.status));
			return (await res.json()) as T;
		} catch {
			return null;
		}
	}
	$effect(() => { load<AssetIndex>('assets-index.json').then((d) => { data = d; failed = !d; }); });
	// details are only fetched once something needs them
	let asked = false;
	$effect(() => {
		if (asked || !(url.asset || url.view === 'compare' || url.view === 'plan')) return;
		asked = true;
		load<Record<string, AssetDetail>>('assets-detail.json').then((d) => {
			details = d;
			if (!d) { asked = false; toast.error('could not load the details; open something again to retry'); }
		});
	});

	// null until read: showing the list first would flash the ruled-out records
	let hidden = $state.raw<string[] | null>(null);
	$effect(() => {
		loadHidden(adminState.active ? adminState.pat : null)
			.then((ids) => (hidden = ids))
			.catch(() => { hidden = []; toast.error('could not read the hidden list'); });
	});
	async function setHidden(id: string, hide: boolean) {
		const pat = adminState.pat;
		if (!pat || !hidden) return;
		hidden = withHidden(hidden, id, hide);
		try {
			await saveHidden(pat, id, hide);
			toast.success(hide ? 'hidden; visitors see it after the deploy' : 'restored');
		} catch {
			hidden = withHidden(hidden, id, !hide);
			toast.error('could not save the change');
		}
	}

	let ruledOut = $derived(new Set(hidden ?? []));
	// signed in, text the public page withholds is put back
	let items = $derived((data?.items ?? []).filter((a) => !ruledOut.has(a.id))
		.map((a) => (priv?.items[a.id]?.full ? { ...a, ...priv.items[a.id].full } as AssetRow : a)));
	let hiddenItems = $derived((data?.items ?? []).filter((a) => ruledOut.has(a.id)));
	let byId = $derived(new Map(items.map((a) => [a.id, a])));
	// only read when signed in; dropped again on sign-out
	let sealed = $state.raw<PrivateData | null>(null);
	let edits = $state.raw<Edits | null>(null);
	$effect(() => {
		if (!adminState.active) { sealed = null; edits = null; project = ''; mark = ''; sort = 'name'; return; }
		const pat = adminState.pat;
		openPrivate((doc) => adminState.decryptContent(doc))
			.then((p) => { if (!sealed) sort = 'priority'; sealed = p; })
			.catch(() => toast.error('could not open your private asset notes'));
		if (pat) loadEdits(pat, (doc) => adminState.decryptContent(doc))
			.then((e) => (edits = e))
			.catch(() => toast.error('could not read your asset edits; editing is off'));
	});
	let priv = $derived(sealed && edits ? applyEdits(sealed, edits) : sealed);
	async function edit(patch: Patch) {
		const pat = adminState.pat;
		if (!pat || !edits) return;
		edits = applyPatch(edits, patch);
		try {
			await saveEdit(pat, patch, (doc) => adminState.decryptContent(doc), (text) => adminState.encryptContent(text));
			toast.success('saved');
		} catch {
			toast.error('not saved');
			// show what the repo holds; if it cannot be read, stop editing rather than show what was not kept
			edits = await loadEdits(pat, (doc) => adminState.decryptContent(doc)).catch(() => null);
		}
	}
	let mine = $derived(priv?.items ?? {});
	let projects = $derived([...new Set(Object.values(mine).flatMap((p) => p.projects ?? []))].sort());
	let matched = $derived(items.filter((a) => matchesAsset(a, filter, mine[a.id]?.projects)
		&& (!project || mine[a.id]?.projects?.includes(project)) && (!mark || mine[a.id]?.state === mark)));
	let shown = $derived(sort === 'priority' ? sortByPriority(matched, mine) : sortAssets(matched, sort));
	let selects = $derived([
		{ key: 'type' as const, label: 'any type', options: facet(items, (a) => typeGroup(a.type)) },
		{ key: 'store' as const, label: 'any store', options: facet(items, (a) => a.store) },
		{ key: 'cost' as const, label: 'any cost', options: facet(items, (a) => a.cost) },
		{ key: 'license' as const, label: 'any license', options: facet(items, (a) => licenseLabel(a.licenseStatus)) }
	]);
	let allFamilies = $derived((data?.families ?? []).map((f) => ({ ...f, ...priv?.families.find((p) => p.id === f.id)?.full })));
	let fullDetails = $derived(details && priv
		? Object.fromEntries(Object.entries(details).map(([id, d]) => [id, { ...d, ...priv.items[id]?.full } as AssetDetail]))
		: details);
	let families = $derived(
		allFamilies
			.map((f) => ({ ...f, members: shown.filter((a) => a.families.includes(f.id)) }))
			.filter((f) => f.members.length)
	);
	// a hidden record can still be opened while signed in, to read it or restore it
	let open = $derived(url.asset ? (byId.get(url.asset) ?? (adminState.active ? hiddenItems.find((a) => a.id === url.asset) : undefined)) : undefined);
	let openHidden = $derived(!!open && ruledOut.has(open.id));
	let compared = $derived(url.compare.map((id) => byId.get(id)).filter((a): a is AssetRow => !!a));

	$effect(() => { void [filter.query, filter.type, filter.store, filter.cost, filter.license, filter.family, sort, project, mark]; limit = STEP; });

	function more(node: HTMLElement) {
		const seen = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) limit += STEP; }, { root: node.closest('.page-content'), rootMargin: '600px' });
		seen.observe(node);
		return { destroy: () => seen.disconnect() };
	}
	const nav = (change: Partial<AssetsUrl>) => goto(assetsHref(url, change), { noScroll: true, keepFocus: true });
	// the comparison outlives the tab: only choosing changes what is kept
	const KEPT = 'cwc-asset-compare';
	function setCompare(compare: string[], change: Partial<AssetsUrl> = {}) {
		localStorage.setItem(KEPT, compare.join(','));
		nav({ compare, ...change });
	}
	$effect(() => {
		if (url.tab !== 'assets' || url.compare.length) return;
		const compare = parseUrl(new URLSearchParams({ compare: localStorage.getItem(KEPT) ?? '' })).compare;
		if (compare.length) goto(assetsHref(url, { compare }), { noScroll: true, keepFocus: true, replaceState: true });
	});
	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape' || url.asset) return; // the dialog handles its own
		if (url.view !== 'list') nav({ view: 'list' });
		else filter = { ...NO_FILTER };
	}

	let familyTitle = $derived(data?.families.find((f) => f.id === filter.family)?.title);
	let filtered = $derived(Object.values(filter).some(Boolean) || !!project || !!mark);
	function clearFilters() { filter = { ...NO_FILTER }; project = ''; mark = ''; }
	function showOnly(change: Partial<typeof filter>) {
		filter = { ...NO_FILTER, ...change };
		nav({ view: 'list', asset: null });
	}
	let comparison = $derived(details ? compareTable(compared, fullDetails!, mine, allFamilies) : null);
	let plans = $derived(Object.fromEntries((priv?.families ?? []).map((f) => [f.id, f.plan])));
	const hrefFor = (id: string) => assetsHref(url, { asset: id });
	let filtering = $derived(url.view === 'list' || url.view === 'families');
</script>

<svelte:window onkeydown={onKey} />

{#if failed}
	<p class="dim">the asset list could not be loaded. reload to try again.</p>
{:else if !data || !hidden}
	<p class="dim">loading…</p>
{:else}
	<div class="layout" class:side={filtering}>
	{#if filtering}
	<div class="controls">
		<input type="search" bind:value={filter.query} placeholder="search {items.length} assets and add-ons" aria-label="search assets" autocomplete="off" />
		{#each selects as s (s.key)}
			<select bind:value={filter[s.key]} aria-label={s.label}>
				<option value="">{s.label}</option>
				{#each s.options as [value, n] (value)}<option {value}>{value} ({n})</option>{/each}
			</select>
		{/each}
		<select bind:value={sort} aria-label="sort by">
			<option value="name">Name A–Z</option>
			<option value="rating">Rating</option>
			{#if priv}<option value="priority">Priority</option>{/if}
		</select>
		{#if priv}
			<select bind:value={project} aria-label="project">
				<option value="">any project</option>
				{#each projects as p (p)}<option value={p}>{p}</option>{/each}
			</select>
			<select bind:value={mark} aria-label="state">
				<option value="">any state</option>
				{#each Object.entries(STATE_LABELS) as [value, label] (value)}<option {value}>{label}</option>{/each}
			</select>
		{/if}
		{#if filtered}<button onclick={clearFilters}>{familyTitle ? `${familyTitle} × ` : ''}clear filters</button>{/if}
	</div>
	{/if}
	<div class="main">
	<div class="views">
		<a href={assetsHref(url, { view: 'list' })} class:on={url.view === 'list'} data-sveltekit-noscroll>all</a>
		<a href={assetsHref(url, { view: 'families' })} class:on={url.view === 'families'} data-sveltekit-noscroll>families</a>
		{#if url.compare.length}
			<a href={assetsHref(url, { view: 'compare' })} class:on={url.view === 'compare'} data-sveltekit-noscroll>compare {url.compare.length}/{MAX_COMPARE}</a>
			<button onclick={() => setCompare([], { view: 'list' })}>clear</button>
		{/if}
		{#if priv}<a href={assetsHref(url, { view: 'plan' })} class:on={url.view === 'plan'} data-sveltekit-noscroll>plan</a>{/if}
		{#if adminState.active && hiddenItems.length}
			<a href={assetsHref(url, { view: 'hidden' })} class:on={url.view === 'hidden'} data-sveltekit-noscroll>hidden {hiddenItems.length}</a>
		{/if}
		<span class="dim count">{shown.length} shown</span>
	</div>

	{#if url.view === 'compare'}
		{#if !compared.length}
			<p class="dim">nothing to compare yet. use “compare” on a card.</p>
		{:else if !comparison}
			<p class="dim">loading details…</p>
		{:else}
			<div class="views">
				<button onclick={() => download('asset-comparison.md', toMarkdown(comparison!))}>download markdown</button>
				<button onclick={() => download('asset-comparison.csv', toCsv(comparison!))}>download csv</button>
			</div>
			<div class="compare">
				<table style:min-width="{6 + compared.length * 11}rem">
					<thead>
						<tr>
							<th></th>
							{#each compared as a (a.id)}
								<th scope="col">
									<AssetImage src={a.image} thumb={a.thumb} alt="" />
									<a class="name" href={assetsHref(url, { asset: a.id })} data-sveltekit-noscroll>{a.name}</a>
									<button onclick={() => setCompare(toggleCompare(url.compare, a.id))}>remove</button>
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each comparison.slice(1) as [label, ...cells] (label)}
							<tr>
								<th scope="row">{label}</th>
								{#each cells as c, i (i)}
									<td>{#if label === 'link' && c}<a href={c} target="_blank" rel="noopener noreferrer">open ↗</a>{:else}{c || '—'}{/if}</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	{:else if url.view === 'hidden' && adminState.active}
		<ul>
			{#each hiddenItems as a (a.id)}
				<li><a href={assetsHref(url, { asset: a.id })} data-sveltekit-noscroll>{a.name}</a> <span class="dim">{a.type}</span> <button onclick={() => setHidden(a.id, false)}>restore</button></li>
			{:else}
				<li class="dim">nothing is hidden.</li>
			{/each}
		</ul>
	{:else if url.view === 'plan' && priv}
		<PlanView {priv} {byId} details={fullDetails} {hrefFor} onedit={edits ? edit : undefined} />
	{:else if url.view === 'families'}
		<FamiliesView {families} {plans} {hrefFor} />
	{:else}
		<div class="cards">
			{#each shown.slice(0, limit) as a (a.id)}
				<article>
					<a class="card" href={assetsHref(url, { asset: a.id })} data-sveltekit-noscroll data-sveltekit-preload-data="off">
						<AssetImage src={a.image} thumb={a.thumb} alt="" />
						<span class="name">{a.name}</span>
						{#if a.creator}<span class="meta">{a.creator}</span>{/if}
						{#if mine[a.id]?.state}<span class="state">{STATE_LABELS[mine[a.id].state!]}</span>{/if}
						<span class="meta">{a.cost}{a.store ? ` · ${a.store}` : ''}{a.rating ? ` · ★ ${a.rating}` : ''}</span>
						<span class="meta">{a.type}</span>
					</a>
					{#if a.url}<a class="listing" href={a.url} target="_blank" rel="noopener noreferrer">open listing ↗</a>{/if}
					<button class:on={url.compare.includes(a.id)} disabled={!url.compare.includes(a.id) && url.compare.length >= MAX_COMPARE}
						onclick={() => setCompare(toggleCompare(url.compare, a.id))}>{url.compare.includes(a.id) ? '✓ comparing' : 'compare'}</button>
				</article>
			{:else}
				<p class="dim">nothing matches.</p>
			{/each}
		</div>
		{#if shown.length > limit}<div use:more><button onclick={() => (limit += STEP)}>show more</button></div>{/if}
	{/if}
	<p class="dim note">prices, licences and ratings are dated snapshots of what each listing said. nothing here is a test result.</p>

	</div>
	</div>

	{#if open}
		{#key open.id}
			<AssetDetails asset={open} mine={priv ? mine[open.id] : undefined}
				edited={edits?.records[open.id]} onedit={edits ? edit : undefined}
				families={data.families.filter((f) => open.families.includes(f.id))}
				onfamily={(family) => showOnly({ family })} ontag={(query) => showOnly({ query })} detail={fullDetails?.[open.id]} closeHref={assetsHref(url, { asset: null })}
				hiddenNow={openHidden}
				onhide={adminState.active ? () => { setHidden(open.id, !openHidden); if (!openHidden) nav({ asset: null }); } : undefined}
				onclose={() => nav({ asset: null })} comparing={url.compare.includes(open.id)}
				oncompare={() => setCompare(toggleCompare(url.compare, open.id))} />
		{/key}
	{:else if url.asset}
		<p class="dim">that asset is not in the list.</p>
	{/if}
{/if}

<style>
	.controls { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.75rem; }
	input, select, button, .views a {
		font-family: var(--font-ui); font-size: 0.68rem; letter-spacing: 0.06em; color: var(--clr-text);
		background: rgba(var(--ui-rgb), 0.06); border: 1px solid var(--glass-border); border-radius: 3px; padding: 0.4rem 0.6rem;
	}
	input { flex: 1 1 100%; font-size: 0.8rem; }
	select { flex: 1 1 8rem; min-width: 0; }
	button, .views a { cursor: pointer; text-decoration: none; text-transform: uppercase; }
	button:disabled { opacity: 0.4; cursor: default; }
	button.on, .views a.on { background: rgba(var(--ui-rgb), 0.2); }
	.views { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin-bottom: 1.25rem; }
	.count { margin-left: auto; }
	.dim { font-family: var(--font-ui); font-size: 0.68rem; opacity: 0.6; }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 1rem; }
	.cards article { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
	.card { display: flex; flex-direction: column; gap: 0.2rem; color: var(--clr-text); text-decoration: none; flex: 1; overflow-wrap: anywhere; }
	.name { font-weight: 500; font-size: 0.85rem; line-height: 1.3; color: var(--clr-text); }
	.meta { font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.55; }
	.compare { overflow-x: auto; }
	table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 0.82rem; }
	th, td { border-top: 1px solid var(--glass-border); padding: 0.4rem 0.5rem; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
	th:first-child { width: 6rem; position: sticky; left: 0; background: var(--glass-bg-heavy); }
	th[scope="row"], thead th:first-child { font-family: var(--font-ui); font-size: 0.6rem; font-weight: normal; letter-spacing: 0.08em; text-transform: uppercase; }
	thead th { font-weight: normal; }
	thead .name { display: block; margin: 0.35rem 0; }
	td a, .listing { color: var(--clr-text); }
	.state { font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.08em; text-transform: uppercase; align-self: start; border: 1px solid var(--glass-border); border-radius: 2px; padding: 0.05rem 0.3rem; }
	.listing { font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.06em; opacity: 0.7; }
	.note { margin-top: 2rem; }
	@media (min-width: 900px) {
		.layout.side { display: grid; grid-template-columns: 13rem minmax(0, 1fr); gap: 1.5rem; align-items: start; }
		.side .controls { flex-direction: column; flex-wrap: nowrap; position: sticky; top: 0.5rem; margin: 0; }
		.side .controls input, .side .controls select { flex: none; width: 100%; }
	}
</style>
