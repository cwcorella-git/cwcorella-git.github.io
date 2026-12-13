<script lang="ts">
	import { goto } from '$app/navigation';
	import {
		NO_FILTER, MAX_COMPARE, matchesAsset, sortAssets, facet, licenseLabel, assetsHref, toggleCompare,
		STATE_LABELS, typeGroup, sortByPriority, compareTable, baselineHeading, toMarkdown, toCsv,
		type AssetIndex, type AssetDetail, type AssetRow, type AssetsUrl
	} from '$lib/assetsLogic';
	import AssetImage from './AssetImage.svelte';
	import AssetDetails from './AssetDetails.svelte';
	import { openPrivate, type PrivateData } from '$lib/privateAssets';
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
			failed = true;
			return null;
		}
	}
	$effect(() => { load<AssetIndex>('assets-index.json').then((d) => (data = d)); });
	// details are only fetched once something needs them
	let asked = false;
	$effect(() => {
		if (asked || !(url.asset || url.view === 'compare' || url.view === 'plan')) return;
		asked = true;
		load<Record<string, AssetDetail>>('assets-detail.json').then((d) => (details = d));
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
	let items = $derived((data?.items ?? []).filter((a) => !ruledOut.has(a.id)));
	let hiddenItems = $derived((data?.items ?? []).filter((a) => ruledOut.has(a.id)));
	let byId = $derived(new Map(items.map((a) => [a.id, a])));
	// only read when signed in; dropped again on sign-out
	let priv = $state.raw<PrivateData | null>(null);
	$effect(() => {
		if (!adminState.active) { priv = null; project = ''; mark = ''; sort = 'name'; return; }
		openPrivate((doc) => adminState.decryptContent(doc))
			.then((p) => { priv = p; sort = 'priority'; })
			.catch(() => toast.error('could not open your private asset notes'));
	});
	let mine = $derived(priv?.items ?? {});
	let projects = $derived([...new Set(Object.values(mine).flatMap((p) => p.projects ?? []))].sort());
	let matched = $derived(items.filter((a) => matchesAsset(a, filter)
		&& (!project || mine[a.id]?.projects?.includes(project)) && (!mark || mine[a.id]?.state === mark)));
	let shown = $derived(sort === 'priority' ? sortByPriority(matched, mine) : sortAssets(matched, sort));
	let selects = $derived([
		{ key: 'type' as const, label: 'any type', options: facet(items, (a) => typeGroup(a.type)) },
		{ key: 'store' as const, label: 'any store', options: facet(items, (a) => a.store) },
		{ key: 'cost' as const, label: 'any cost', options: facet(items, (a) => a.cost) },
		{ key: 'license' as const, label: 'any license', options: facet(items, (a) => licenseLabel(a.licenseStatus)) }
	]);
	let families = $derived(
		(data?.families ?? [])
			.map((f) => ({ ...f, members: shown.filter((a) => a.families.includes(f.id)) }))
			.filter((f) => f.members.length)
	);
	let open = $derived(url.asset ? byId.get(url.asset) : undefined);
	let compared = $derived(url.compare.map((id) => byId.get(id)).filter((a): a is AssetRow => !!a));

	$effect(() => { void [filter.query, filter.type, filter.store, filter.cost, filter.license, filter.family, sort, project, mark]; limit = STEP; });

	function more(node: HTMLElement) {
		const seen = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) limit += STEP; }, { rootMargin: '600px' });
		seen.observe(node);
		return { destroy: () => seen.disconnect() };
	}
	const nav = (change: Partial<AssetsUrl>) => goto(assetsHref(url, change), { noScroll: true, keepFocus: true });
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
	let comparison = $derived(details ? compareTable(compared, details, mine, data?.families ?? []) : null);
	let planTable = $derived([
		['job', 'pick', 'price', 'licence', 'test plan'],
		...(priv?.families ?? []).map((f) => {
			const a = f.pick ? byId.get(f.pick) : undefined;
			return [f.title ?? f.id, a?.name ?? 'no pick', (a && details?.[a.id]?.price) ?? '', a ? licenseLabel(a.licenseStatus) : '', f.plan ?? ''];
		})
	]);

	function download(name: string, table: string[][], kind: 'md' | 'csv') {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([kind === 'md' ? toMarkdown(table) : toCsv(table)], { type: kind === 'md' ? 'text/markdown' : 'text/csv' }));
		a.download = `${name}.${kind}`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	}
</script>

<svelte:window onkeydown={onKey} />

{#if failed}
	<p class="dim">the asset list could not be loaded. reload to try again.</p>
{:else if !data || !hidden}
	<p class="dim">loading…</p>
{:else}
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
	<div class="views">
		<a href={assetsHref(url, { view: 'list' })} class:on={url.view === 'list'} data-sveltekit-noscroll>all</a>
		<a href={assetsHref(url, { view: 'families' })} class:on={url.view === 'families'} data-sveltekit-noscroll>families</a>
		{#if url.compare.length}
			<a href={assetsHref(url, { view: 'compare' })} class:on={url.view === 'compare'} data-sveltekit-noscroll>compare {url.compare.length}/{MAX_COMPARE}</a>
			<button onclick={() => nav({ compare: [], view: 'list' })}>clear</button>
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
				<button onclick={() => download('asset-comparison', comparison!, 'md')}>download markdown</button>
				<button onclick={() => download('asset-comparison', comparison!, 'csv')}>download csv</button>
			</div>
			<div class="compare">
				<table style:min-width="{6 + compared.length * 11}rem">
					<thead>
						<tr>
							<th></th>
							{#each compared as a (a.id)}
								<th scope="col">
									<AssetImage src={a.image} alt="" />
									<a class="name" href={assetsHref(url, { asset: a.id })} data-sveltekit-noscroll>{a.name}</a>
									<button onclick={() => nav({ compare: toggleCompare(url.compare, a.id) })}>remove</button>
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
				<li>{a.name} <span class="dim">{a.type}</span> <button onclick={() => setHidden(a.id, false)}>restore</button></li>
			{:else}
				<li class="dim">nothing is hidden.</li>
			{/each}
		</ul>
	{:else if url.view === 'plan' && priv}
		<div class="views">
			<button disabled={!details} onclick={() => download('asset-plan', planTable, 'md')}>download markdown</button>
			<button disabled={!details} onclick={() => download('asset-plan', planTable, 'csv')}>download csv</button>
		</div>
		{#each priv.families as f (f.id)}
			{@const a = f.pick ? byId.get(f.pick) : undefined}
			<details>
				<summary>{f.title} <span class="dim">{a?.name ?? 'no pick'}</span></summary>
				{#if a}
					<p><a href={assetsHref(url, { asset: a.id })} data-sveltekit-noscroll>{a.name}</a> <span class="dim">{a.cost} · {licenseLabel(a.licenseStatus)}</span></p>
					{#if details?.[a.id]?.price}<p>{details[a.id].price}</p>{/if}
				{/if}
				{#if f.plan}<h3>test plan</h3><p>{f.plan}</p>{/if}
			</details>
		{/each}
	{:else if url.view === 'families'}
		<p class="dim">tools that overlap in what they do.</p>
		{#each families as f (f.id)}
			<details>
				<summary>{f.title} <span class="dim">{f.members.length}</span></summary>
				{#if f.blender}<h3>{baselineHeading(f.id)}</h3><p>{f.blender}</p>{/if}
				{#if f.notes}<h3>what the tools add</h3><p>{f.notes}</p>{/if}
				{#if f.sources}<p class="dim">sources: {#each f.sources as u (u)}<a href={u} target="_blank" rel="noopener noreferrer">{new URL(u).hostname.replace(/^www\./, '')}</a> {/each}</p>{/if}
				{#if f.blender || f.notes}<h3>listed tools</h3>{/if}
				<ul>
					{#each f.members as a (a.id)}
						<li><a href={assetsHref(url, { asset: a.id })} data-sveltekit-noscroll>{a.name}</a> <span class="dim">{a.cost}{a.store ? ` · ${a.store}` : ''}</span></li>
					{/each}
				</ul>
			</details>
		{:else}
			<p class="dim">nothing matches.</p>
		{/each}
	{:else}
		<div class="cards">
			{#each shown.slice(0, limit) as a (a.id)}
				<article>
					<a class="card" href={assetsHref(url, { asset: a.id })} data-sveltekit-noscroll data-sveltekit-preload-data="off">
						<AssetImage src={a.image} alt="" />
						<span class="name">{a.name}</span>
						{#if a.creator}<span class="meta">{a.creator}</span>{/if}
						<span class="meta">{a.cost}{a.store ? ` · ${a.store}` : ''}{a.rating ? ` · ★ ${a.rating}` : ''}</span>
						<span class="meta">{a.type}</span>
					</a>
					{#if a.url}<a class="listing" href={a.url} target="_blank" rel="noopener noreferrer">open listing ↗</a>{/if}
					<button class:on={url.compare.includes(a.id)} disabled={!url.compare.includes(a.id) && url.compare.length >= MAX_COMPARE}
						onclick={() => nav({ compare: toggleCompare(url.compare, a.id) })}>{url.compare.includes(a.id) ? '✓ comparing' : 'compare'}</button>
				</article>
			{:else}
				<p class="dim">nothing matches.</p>
			{/each}
		</div>
		{#if shown.length > limit}<div use:more><button onclick={() => (limit += STEP)}>show more</button></div>{/if}
	{/if}
	<p class="dim note">prices, licences and ratings are dated snapshots of what each listing said. nothing here is a test result.</p>

	{#if open}
		{#key open.id}
			<AssetDetails asset={open} mine={priv ? mine[open.id] : undefined}
				families={data.families.filter((f) => open.families.includes(f.id))}
				onfamily={(family) => showOnly({ family })} ontag={(query) => showOnly({ query })} detail={details?.[open.id]} closeHref={assetsHref(url, { asset: null })}
				onhide={adminState.active ? () => { setHidden(open.id, true); nav({ asset: null }); } : undefined}
				onclose={() => nav({ asset: null })} comparing={url.compare.includes(open.id)}
				oncompare={() => nav({ compare: toggleCompare(url.compare, open.id) })} />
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
	.listing { font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.06em; opacity: 0.7; }
	.note { margin-top: 2rem; }
	details { border-top: 1px solid var(--glass-border); padding: 0.6rem 0; }
	summary { cursor: pointer; }
	li { margin: 0.3rem 0; font-size: 0.85rem; }
	li a, p a { color: var(--clr-text); }
	h3 { font-size: 0.9rem; font-weight: 500; margin: 1rem 0 0.25rem; }
	details p { font-size: 0.85rem; }
</style>
