<script lang="ts">
	import { baselineHeading, type AssetRow, type Family } from '$lib/assetsLogic';

	let { families, plans, hrefFor }: {
		families: (Family & { members: AssetRow[] })[]; plans: Record<string, string | undefined>; hrefFor: (id: string) => string;
	} = $props();

	let chosen = $state('');
	// a wide screen always shows one family; a phone shows the list until one is tapped
	let f = $derived(families.find((x) => x.id === chosen) ?? families[0]);
</script>

<p class="dim">tools that overlap in what they do.</p>
{#if !f}
	<p class="dim">nothing matches.</p>
{:else}
	<div class="split" class:open={!!chosen}>
		<nav aria-label="tool families">
			{#each families as x (x.id)}
				<button class:on={x.id === f.id} onclick={() => (chosen = x.id)}>{x.title} <span>{x.members.length}</span></button>
			{/each}
		</nav>
		<section>
			<button class="back" onclick={() => (chosen = '')}>← all families</button>
			<h2>{f.title}</h2>
			{#if f.blender}<h3>{baselineHeading(f.id)}</h3><p>{f.blender}</p>{/if}
			{#if f.notes}<h3>what the tools add</h3><p>{f.notes}</p>{/if}
			{#if plans[f.id]}<h3>test plan</h3><p>{plans[f.id]}</p>{/if}
			<h3>listed tools</h3>
			<ul>
				{#each f.members as a (a.id)}
					<li><a href={hrefFor(a.id)} data-sveltekit-noscroll>{a.name}</a> <span class="dim">{a.cost}{a.store ? ` · ${a.store}` : ''}</span></li>
				{/each}
			</ul>
			{#if f.sources}<p class="dim">sources: {#each f.sources as u (u)}<a href={u} target="_blank" rel="noopener noreferrer">{new URL(u).hostname.replace(/^www\./, '')}</a> {/each}</p>{/if}
		</section>
	</div>
{/if}

<style>
	button { font-family: var(--font-ui); font-size: 0.68rem; color: var(--clr-text); background: none; border: 0; cursor: pointer; }
	nav button { display: flex; justify-content: space-between; gap: 0.5rem; width: 100%; text-align: left; padding: 0.5rem; border-top: 1px solid var(--glass-border); }
	nav button.on { background: rgba(var(--ui-rgb), 0.18); }
	nav span, .dim { opacity: 0.6; }
	.dim { font-family: var(--font-ui); font-size: 0.68rem; }
	h2 { font-size: 1rem; font-weight: 500; margin: 0; }
	h3 { font-size: 0.85rem; font-weight: 500; margin: 1rem 0 0.25rem; }
	p { font-size: 0.85rem; }
	a { color: var(--clr-text); }
	li { margin: 0.3rem 0; font-size: 0.85rem; }
	section { min-width: 0; }
	.split:not(.open) section, .split.open nav, .split:not(.open) .back { display: none; }
	@media (min-width: 900px) {
		.split { display: grid; grid-template-columns: 17rem minmax(0, 1fr); gap: 1.5rem; align-items: start; }
		.split:not(.open) section, .split.open nav { display: block; }
		.split .back { display: none; }
		nav { max-height: 75vh; overflow-y: auto; position: sticky; top: 4.5rem; }
	}
</style>
