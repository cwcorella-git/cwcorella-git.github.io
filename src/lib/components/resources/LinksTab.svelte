<script lang="ts">
	import data from '$lib/resources.json';
	import {
		sortResources, facetOf, plain, host, formatStars, matches,
		type Resource, type Cluster, type ResourceSort
	} from '$lib/resourcesLogic';
	import { adminState } from '$lib/admin/state.svelte';
	import { assignmentsStore } from '$lib/resources/assignmentsStore.svelte';
	import { inProject, projectsFor } from '$lib/resources/assignments';

	const all = data.items as Resource[];
	const clusters = data.clusters as Cluster[];

	// Same shape as the game assets tab: filters down the side, cards in a grid, a dialog for one item.
	let filter = $state({ query: '', cluster: '', kind: '', license: '', cost: '', selfHostableOnly: false });
	let sort = $state<ResourceSort>('topic');
	let project = $state('');
	let openId = $state<string | null>(null);
	let adding = $state(false);
	let newProject = $state('');
	let copied = $state(false);
	const STEP = 60;
	let limit = $state(STEP);

	// Project assignments are private: only an admin loads them, and the public data carries none.
	$effect(() => { if (adminState.active) void assignmentsStore.load(); else project = ''; });
	let pool = $derived(adminState.active && project ? inProject(assignmentsStore.data, all, project) : all);
	let matched = $derived(pool.filter((r) => matches(r, filter)));
	let shown = $derived(sortResources(matched, sort, clusters));
	let visible = $derived(shown.slice(0, limit));
	let sections = $derived(
		sort === 'topic'
			? clusters.map((c) => ({ c, items: visible.filter((r) => r.cluster === c.id) })).filter((s) => s.items.length)
			: [{ c: null, items: visible }]
	);
	let selects = $derived([
		{ key: 'cluster' as const, label: 'any topic', options: clusters.map((c) => [c.id, c.name, pool.filter((r) => r.cluster === c.id).length] as const).filter((o) => o[2]) },
		{ key: 'kind' as const, label: 'any kind', options: facetOf(pool, (r) => r.kind).map(([v, n]) => [v, plain(v), n] as const) },
		{ key: 'license' as const, label: 'any license', options: facetOf(pool, (r) => r.license).map(([v, n]) => [v, plain(v), n] as const) },
		{ key: 'cost' as const, label: 'any cost', options: facetOf(pool, (r) => r.cost).map(([v, n]) => [v, plain(v), n] as const) }
	]);
	let filtered = $derived(!!(filter.query || filter.cluster || filter.kind || filter.license || filter.cost || filter.selfHostableOnly || project));
	function clear() { filter = { query: '', cluster: '', kind: '', license: '', cost: '', selfHostableOnly: false }; project = ''; }
	$effect(() => { void [filter.query, filter.cluster, filter.kind, filter.license, filter.cost, filter.selfHostableOnly, sort, project]; limit = STEP; });

	let open = $derived(openId ? all.find((r) => r.id === openId) : undefined);
	const topic = (r: Resource) => clusters.find((c) => c.id === r.cluster)?.name ?? '';
	const bits = (r: Resource) => [
		plain(r.kind),
		r.license && r.license !== 'not-applicable' && r.license !== 'unknown' ? plain(r.license) : '',
		r.cost && r.cost !== 'unknown' ? plain(r.cost) : '',
		r.selfHostable === 'yes' ? 'self-hostable' : ''
	].filter(Boolean);

	function more(node: HTMLElement) {
		const seen = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) limit += STEP; }, { root: node.closest('.page-content'), rootMargin: '600px' });
		seen.observe(node);
		return { destroy: () => seen.disconnect() };
	}
	// showModal puts it in the top layer: the glass panel's backdrop-filter would otherwise trap position:fixed
	function modal(node: HTMLDialogElement) {
		node.showModal();
		return { destroy: () => node.close() };
	}
	function close() { openId = null; adding = false; newProject = ''; copied = false; }
	async function copy(u: string) {
		try { await navigator.clipboard.writeText(u); copied = true; } catch { copied = false; }
	}
	async function addTo(id: string) {
		const name = newProject;
		newProject = ''; adding = false;
		if (name.trim()) await assignmentsStore.assign(id, name);
	}
	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && !openId) clear();
	}
</script>

<svelte:window onkeydown={onKey} />

<div class="layout">
	<div class="controls">
		<input type="search" bind:value={filter.query} placeholder="search {all.length} links" aria-label="search links" autocomplete="off" spellcheck="false" />
		{#each selects as s (s.key)}
			<select bind:value={filter[s.key]} aria-label={s.label}>
				<option value="">{s.label}</option>
				{#each s.options as [value, label, n] (value)}<option {value}>{label} ({n})</option>{/each}
			</select>
		{/each}
		<label class="check"><input type="checkbox" bind:checked={filter.selfHostableOnly} /><span>self-hostable only</span></label>
		<select bind:value={sort} aria-label="sort by">
			<option value="topic">Topic</option>
			<option value="name">Name A–Z</option>
			<option value="stars">Stars</option>
		</select>
		{#if adminState.active && assignmentsStore.data.projects.length}
			<select bind:value={project} aria-label="project">
				<option value="">any project</option>
				{#each assignmentsStore.data.projects as p (p)}<option value={p}>{p}</option>{/each}
			</select>
		{/if}
		{#if filtered}<button onclick={clear}>clear filters</button>{/if}
	</div>

	<div class="main">
		<div class="views"><span class="dim count">{shown.length} shown</span></div>
		{#each sections as s (s.c?.id ?? 'all')}
			<section>
				{#if s.c}<h2>{s.c.name} <span class="dim">{s.items.length}{s.items.length < matched.filter((r) => r.cluster === s.c.id).length ? '+' : ''}</span></h2>{/if}
				<div class="cards">
					{#each s.items as r (r.id)}
						<article>
							<button class="card" onclick={() => (openId = r.id)} aria-label="details for {r.name}">
								<span class="top"><span class="name">{r.name}</span>{#if r.stars !== undefined}<span class="stars">★ {formatStars(r.stars)}</span>{/if}</span>
								<span class="meta">{host(r.url)}</span>
								<span class="blurb">{r.oneLiner}</span>
								<span class="meta">{bits(r).join(' · ')}</span>
								{#if adminState.active}
									{#each projectsFor(assignmentsStore.data, r.id) as p (p)}<span class="state">{p}</span>{/each}
								{/if}
							</button>
							<a class="listing" href={r.url} target="_blank" rel="noopener noreferrer">open ↗</a>
						</article>
					{/each}
				</div>
			</section>
		{:else}
			<p class="dim">nothing matches.</p>
		{/each}
		{#if shown.length > limit}<div use:more><button onclick={() => (limit += STEP)}>show more</button></div>{/if}
		<p class="dim note">stars are GitHub's count on the day it was read. a link is not an endorsement.</p>
	</div>
</div>

{#if open}
	{#key open.id}
		<dialog use:modal aria-label={open.name} oncancel={(e) => { e.preventDefault(); close(); }}>
			<header>
				<div>
					<h2>{open.name}</h2>
					<p class="meta">{host(open.url)}{#if open.stars !== undefined} · ★ {formatStars(open.stars)}{/if}</p>
				</div>
				<button class="x" onclick={close}>close ×</button>
			</header>
			<p>{open.oneLiner}</p>
			<p><a href={open.url} target="_blank" rel="noopener noreferrer">open the link ↗</a> <button onclick={() => copy(open!.url)}>{copied ? 'copied' : 'copy link'}</button></p>
			<dl>
				<dt>topic</dt><dd><button class="chip" onclick={() => { filter.cluster = open!.cluster; close(); }}>{topic(open)}</button></dd>
				<dt>kind</dt><dd><button class="chip" onclick={() => { filter.kind = open!.kind; close(); }}>{plain(open.kind)}</button></dd>
				{#if open.license && open.license !== 'not-applicable'}<dt>license</dt><dd>{plain(open.license)}</dd>{/if}
				{#if open.cost}<dt>cost</dt><dd>{plain(open.cost)}</dd>{/if}
				{#if open.selfHostable && open.selfHostable !== 'not-applicable'}<dt>self-hostable</dt><dd>{open.selfHostable}</dd>{/if}
				{#if open.decentralized && open.decentralized !== 'not-applicable'}<dt>decentralized</dt><dd>{open.decentralized}</dd>{/if}
			</dl>
			{#if open.tags.length}
				<p>{#each open.tags as t (t)}<button class="chip" onclick={() => { filter.query = t; close(); }}>{t}</button> {/each}</p>
			{/if}
			{#if adminState.active}
				<h3>projects</h3>
				<p>
					{#each projectsFor(assignmentsStore.data, open.id) as p (p)}
						<span class="chip on">{p} <button class="x" onclick={() => assignmentsStore.unassign(open!.id, p)} aria-label="remove from {p}">×</button></span>
					{/each}
					{#if adding}
						<input list="proj-list" bind:value={newProject} placeholder="project" aria-label="project name"
							onkeydown={(e) => { if (e.key === 'Enter') addTo(open!.id); if (e.key === 'Escape') { adding = false; newProject = ''; } }} />
					{:else}
						<button class="chip" onclick={() => { adding = true; newProject = ''; }}>+ project</button>
					{/if}
				</p>
			{/if}
		</dialog>
	{/key}
{/if}
<datalist id="proj-list">{#each assignmentsStore.data.projects as p (p)}<option value={p}></option>{/each}</datalist>

<style>
	.controls { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.75rem; }
	input, select, button, .listing {
		font-family: var(--font-ui); font-size: 0.68rem; letter-spacing: 0.06em; color: var(--clr-text);
		background: rgba(var(--ui-rgb), 0.06); border: 1px solid var(--glass-border); border-radius: 3px; padding: 0.4rem 0.6rem;
	}
	input[type='search'] { flex: 1 1 100%; font-size: 0.8rem; }
	select { flex: 1 1 8rem; min-width: 0; }
	button { cursor: pointer; text-transform: uppercase; }
	.check { display: flex; align-items: center; gap: 0.5rem; font-family: var(--font-ui); font-size: 0.68rem; letter-spacing: 0.06em; flex: 1 1 100%; cursor: pointer; }
	.check input { width: auto; flex: none; padding: 0; margin: 0; }
	.views { display: flex; align-items: center; margin-bottom: 1.25rem; }
	.count { margin-left: auto; }
	.dim { font-family: var(--font-ui); font-size: 0.68rem; opacity: 0.6; }
	section { margin-bottom: 2rem; }
	h2 { font-size: 1rem; font-weight: 500; margin: 0 0 0.75rem; }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 1rem; }
	.cards article { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
	.card {
		display: flex; flex-direction: column; align-items: flex-start; gap: 0.25rem; flex: 1; text-align: left;
		text-transform: none; overflow-wrap: anywhere; padding: 0.7rem 0.75rem;
	}
	.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; width: 100%; }
	.stars { font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.04em; white-space: nowrap; border: 1px solid var(--glass-border); border-radius: 2px; padding: 0.05rem 0.35rem; }
	.name { font-weight: 500; font-size: 0.85rem; line-height: 1.3; letter-spacing: 0; }
	.meta { font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.55; }
	.blurb {
		font-size: 0.78rem; line-height: 1.4; letter-spacing: 0; opacity: 0.85;
		display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
	}
	.state { font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.08em; text-transform: uppercase; border: 1px solid var(--glass-border); border-radius: 2px; padding: 0.05rem 0.3rem; }
	.listing { font-size: 0.62rem; text-decoration: none; text-transform: uppercase; opacity: 0.7; align-self: flex-start; }
	.note { margin-top: 2rem; }
	dialog { width: min(560px, calc(100vw - 1rem)); max-height: calc(100dvh - 1.5rem); padding: 1.25rem; overflow-y: auto; overflow-wrap: anywhere;
		color: var(--clr-text); background: var(--glass-bg-heavy); border: 1px solid var(--glass-border);
		backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); }
	dialog::backdrop { background: rgba(0, 0, 0, 0.55); }
	dialog header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
	dialog h2 { margin: 0 0 0.25rem; }
	dialog p { font-size: 0.88rem; line-height: 1.5; }
	dialog a { color: var(--clr-text); }
	dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.35rem 1rem; margin: 1rem 0; font-size: 0.82rem; }
	dt { font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.55; align-self: center; }
	dd { margin: 0; }
	h3 { font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.6; font-weight: normal; margin: 1rem 0 0.25rem; }
	.chip.on { display: inline-flex; gap: 0.4rem; align-items: center; border: 1px solid var(--glass-border); border-radius: 3px; padding: 0.2rem 0.5rem; font-family: var(--font-ui); font-size: 0.62rem; text-transform: uppercase; }
	.chip.on .x { background: none; border: none; padding: 0; }
	@media (min-width: 900px) {
		.layout { display: grid; grid-template-columns: 13rem minmax(0, 1fr); gap: 1.5rem; align-items: start; }
		.controls { flex-direction: column; flex-wrap: nowrap; position: sticky; top: 0.5rem; margin: 0; }
		.controls input[type='search'], .controls select { flex: none; width: 100%; }
		.controls .check { flex: none; }
	}
</style>
