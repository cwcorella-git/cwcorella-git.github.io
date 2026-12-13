<script lang="ts">
	import { goto } from '$app/navigation';
	import {
		NO_FILTER, MAX_COMPARE, matchesAsset, sortAssets, facet, licenseLabel, assetsHref, toggleCompare,
		type AssetIndex, type AssetDetail, type AssetRow, type AssetsUrl
	} from '$lib/assetsLogic';
	import AssetImage from './AssetImage.svelte';

	let { url }: { url: AssetsUrl } = $props();

	let data = $state.raw<AssetIndex | null>(null);
	let details = $state.raw<Record<string, AssetDetail> | null>(null);
	let failed = $state(false);
	let filter = $state({ ...NO_FILTER });
	let sort = $state<'name' | 'rating'>('name');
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
		if (asked || !(url.asset || url.view === 'compare')) return;
		asked = true;
		load<Record<string, AssetDetail>>('assets-detail.json').then((d) => (details = d));
	});

	let items = $derived(data?.items ?? []);
	let byId = $derived(new Map(items.map((a) => [a.id, a])));
	let shown = $derived(sortAssets(items.filter((a) => matchesAsset(a, filter)), sort));
	let selects = $derived([
		{ key: 'type' as const, label: 'any type', options: facet(items, (a) => a.type) },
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

	$effect(() => { void [filter.query, filter.type, filter.store, filter.cost, filter.license, sort]; limit = STEP; });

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

	// showModal puts it in the top layer: the glass panel's backdrop-filter would otherwise trap position:fixed
	function modal(node: HTMLDialogElement) {
		node.showModal();
		return { destroy: () => node.close() };
	}
	const FIELDS: [keyof AssetDetail, string][] = [
		['creator', 'by'], ['price', 'price'], ['license', 'license'], ['commercialUse', 'commercial use'],
		['blender', 'Blender'], ['engine', 'engine'], ['ratingCount', 'ratings'], ['lastUpdate', 'last update'],
		['addedValue', 'added value'], ['nativeAlternative', 'built-in alternative'], ['captured', 'listing read on']
	];
	const host = (u: string) => new URL(u).hostname.replace(/^www\./, '');
</script>

<svelte:window onkeydown={onKey} />

{#if failed}
	<p class="dim">the asset list could not be loaded. reload to try again.</p>
{:else if !data}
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
		</select>
	</div>
	<div class="views">
		<a href={assetsHref(url, { view: 'list' })} class:on={url.view === 'list'} data-sveltekit-noscroll>all</a>
		<a href={assetsHref(url, { view: 'families' })} class:on={url.view === 'families'} data-sveltekit-noscroll>families</a>
		{#if url.compare.length}
			<a href={assetsHref(url, { view: 'compare' })} class:on={url.view === 'compare'} data-sveltekit-noscroll>compare {url.compare.length}/{MAX_COMPARE}</a>
			<button onclick={() => nav({ compare: [], view: 'list' })}>clear</button>
		{/if}
		<span class="dim count">{shown.length} shown</span>
	</div>

	{#if url.view === 'compare'}
		<div class="compare">
			{#each compared as a (a.id)}
				<article>
					<AssetImage src={a.image} alt="" />
					<a class="name" href={assetsHref(url, { asset: a.id })} data-sveltekit-noscroll>{a.name}</a>
					<dl>
						<dt>type</dt><dd>{a.type}</dd>
						<dt>store</dt><dd>{a.store ?? '—'}</dd>
						<dt>cost</dt><dd>{a.cost}</dd>
						<dt>rating</dt><dd>{a.rating ?? '—'}</dd>
						{#each FIELDS as [key, label] (key)}
							<dt>{label}</dt><dd>{details?.[a.id]?.[key] ?? '—'}</dd>
						{/each}
					</dl>
					<button onclick={() => nav({ compare: toggleCompare(url.compare, a.id) })}>remove</button>
				</article>
			{:else}
				<p class="dim">nothing to compare yet. use “compare” on a card.</p>
			{/each}
		</div>
	{:else if url.view === 'families'}
		<p class="dim">tools that overlap in what they do.</p>
		{#each families as f (f.id)}
			<details>
				<summary>{f.title} <span class="dim">{f.members.length}</span></summary>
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
						<span class="meta">{a.cost}{a.store ? ` · ${a.store}` : ''}{a.rating ? ` · ★ ${a.rating}` : ''}</span>
						<span class="meta">{a.type}</span>
					</a>
					<button class:on={url.compare.includes(a.id)} disabled={!url.compare.includes(a.id) && url.compare.length >= MAX_COMPARE}
						onclick={() => nav({ compare: toggleCompare(url.compare, a.id) })}>{url.compare.includes(a.id) ? '✓ comparing' : 'compare'}</button>
				</article>
			{:else}
				<p class="dim">nothing matches.</p>
			{/each}
		</div>
		{#if shown.length > limit}<div use:more><button onclick={() => (limit += STEP)}>show more</button></div>{/if}
	{/if}

	{#if open}
		{@const d = details?.[open.id]}
		<dialog use:modal aria-label={open.name} oncancel={(e) => { e.preventDefault(); nav({ asset: null }); }}>
			<div class="sheet">
				<a class="close" href={assetsHref(url, { asset: null })} data-sveltekit-noscroll>close ×</a>
				<h2>{open.name}</h2>
				{#if open.image}<div class="hero"><AssetImage src={open.image} alt={open.name} /></div>{/if}
				<p class="meta">{open.type}{open.store ? ` · ${open.store}` : ''} · {open.cost} · {licenseLabel(open.licenseStatus)}</p>
				{#if open.summary}<p>{open.summary}</p>{/if}
				{#if d?.url}<p><a href={d.url} target="_blank" rel="noopener noreferrer">open the listing ↗</a></p>{/if}
				{#if !d}<p class="dim">loading details…</p>{:else}
					<dl>
						{#each FIELDS as [key, label] (key)}
							{#if d[key]}<dt>{label}</dt><dd>{d[key]}</dd>{/if}
						{/each}
					</dl>
					{#if d.features}<h3>features</h3><ul>{#each d.features as f, i (i)}<li>{f}</li>{/each}</ul>{/if}
					{#if d.evidence}<h3>sources</h3><ul>{#each d.evidence as u (u)}<li><a href={u} target="_blank" rel="noopener noreferrer">{host(u)}</a></li>{/each}</ul>{/if}
				{/if}
				<button onclick={() => nav({ compare: toggleCompare(url.compare, open.id) })}>{url.compare.includes(open.id) ? 'remove from compare' : 'add to compare'}</button>
			</div>
		</dialog>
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
	.compare { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1rem; }
	.compare article { min-width: 0; display: flex; flex-direction: column; gap: 0.4rem; overflow-wrap: anywhere; }
	dl { margin: 0.5rem 0; font-size: 0.82rem; }
	dt { font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.55; margin-top: 0.6rem; }
	dd { margin: 0; }
	details { border-top: 1px solid var(--glass-border); padding: 0.6rem 0; }
	summary { cursor: pointer; }
	li { margin: 0.3rem 0; font-size: 0.85rem; }
	li a, p a { color: var(--clr-text); }
	dialog { width: min(640px, calc(100vw - 1rem)); max-height: calc(100dvh - 2rem); padding: 0; overflow-y: auto; overflow-wrap: anywhere;
		color: var(--clr-text); background: var(--glass-bg-heavy); border: 1px solid var(--glass-border);
		backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); }
	dialog::backdrop { background: rgba(0, 0, 0, 0.55); }
	.sheet { padding: 1.25rem; }
	.close { float: right; font-family: var(--font-ui); font-size: 0.68rem; color: var(--clr-text); }
	.hero { max-width: 420px; margin-bottom: 0.75rem; }
	h2 { font-size: 1.1rem; font-weight: 500; }
	h3 { font-size: 0.9rem; font-weight: 500; margin-top: 1.25rem; }
</style>
