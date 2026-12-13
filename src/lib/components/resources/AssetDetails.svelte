<script lang="ts">
	import { FIELDS, PRIVATE_FIELDS, LICENSE_HINTS, privateText, licenseLabel, type AssetDetail, type AssetRow, type Family } from '$lib/assetsLogic';
	import type { PrivateAsset } from '$lib/privateAssets';
	import AssetImage from './AssetImage.svelte';

	let { asset, detail: d, closeHref, comparing, onclose, oncompare, onhide, mine, families, onfamily, ontag }: {
		asset: AssetRow; detail: AssetDetail | undefined; closeHref: string; comparing: boolean;
		onclose: () => void; oncompare: () => void; onhide?: () => void; mine?: PrivateAsset;
		families: Family[]; onfamily: (id: string) => void; ontag: (tag: string) => void;
	} = $props();

	// showModal puts it in the top layer: the glass panel's backdrop-filter would otherwise trap position:fixed
	function modal(node: HTMLDialogElement) {
		node.showModal();
		return { destroy: () => node.close() };
	}
	let copied = $state(false);
	async function copy(u: string) {
		try { await navigator.clipboard.writeText(u); copied = true; } catch { copied = false; }
	}
	const host = (u: string) => new URL(u).hostname.replace(/^www\./, '');
</script>

<dialog use:modal aria-label={asset.name} oncancel={(e) => { e.preventDefault(); onclose(); }}>
	<header>
		<div>
			<h2>{asset.name}</h2>
			<p class="meta">{asset.type}{asset.store ? ` · ${asset.store}` : ''} · {asset.cost} · {licenseLabel(asset.licenseStatus)}</p>
		</div>
		<a class="close" href={closeHref} data-sveltekit-noscroll>close ×</a>
	</header>
	<div class="cols">
		<div class="col">
			{#if asset.image}<div class="hero"><AssetImage src={asset.image} alt={asset.name} /></div>{/if}
			{#if asset.summary}<p>{asset.summary}</p>{/if}
			{#if asset.url}<p><a href={asset.url} target="_blank" rel="noopener noreferrer">open the listing ↗</a> <button onclick={() => copy(asset.url!)}>{copied ? 'copied' : 'copy link'}</button></p>{/if}
			{#if d?.creatorUrl}<p><a href={d.creatorUrl} target="_blank" rel="noopener noreferrer">more by this creator ↗</a></p>{/if}
			<button onclick={oncompare}>{comparing ? 'remove from compare' : 'add to compare'}</button>
			{#if onhide}<button onclick={onhide}>hide</button>{/if}
			{#if asset.licenseStatus && LICENSE_HINTS[asset.licenseStatus]}<p class="hint">{LICENSE_HINTS[asset.licenseStatus]}</p>{/if}
			{#if families.length}
				<h3>does the same job as</h3>
				<p>{#each families as f (f.id)}<button class="chip" onclick={() => onfamily(f.id)}>{f.title}</button> {/each}</p>
			{/if}
			{#if asset.tags.length}
				<p>{#each asset.tags as t (t)}<button class="chip" onclick={() => ontag(t)}>{t}</button> {/each}</p>
			{/if}
			{#if mine}
				<dl class="mine">
					{#each PRIVATE_FIELDS as [key, label] (key)}
						{#if privateText(mine, key)}<div><dt>{label}</dt><dd>{privateText(mine, key)}</dd></div>{/if}
					{/each}
				</dl>
			{/if}
		</div>
		{#if !d}
			<p class="meta">loading details…</p>
		{:else}
			<dl class="col">
				{#each FIELDS as [key, label] (key)}
					{#if d[key]}<div><dt>{label}</dt><dd>{d[key]}</dd></div>{/if}
				{/each}
			</dl>
			<div class="col">
				{#if d.features}<h3>features</h3><ul>{#each d.features as f, i (i)}<li>{f}</li>{/each}</ul>{/if}
				{#if mine?.evidence}
					<details>
					<summary>evidence notes ({mine.evidence.length})</summary>
					<ul>{#each mine.evidence as e, i (i)}<li>{#if e.kind}<b>{e.kind}:</b> {/if}{e.text}{#if e.source} <a href={e.source} target="_blank" rel="noopener noreferrer">↗</a>{/if}</li>{/each}</ul>
					</details>
				{/if}
				{#if d.evidence}<h3>sources</h3><ul>{#each d.evidence as u (u)}<li><a href={u} target="_blank" rel="noopener noreferrer">{host(u)}</a></li>{/each}</ul>{/if}
			</div>
		{/if}
	</div>
</dialog>

<style>
	dialog { width: min(640px, calc(100vw - 1rem)); max-height: calc(100dvh - 1.5rem); padding: 1.25rem; overflow-y: auto; overflow-wrap: anywhere;
		color: var(--clr-text); background: var(--glass-bg-heavy); border: 1px solid var(--glass-border);
		backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); }
	dialog::backdrop { background: rgba(0, 0, 0, 0.55); }
	header { display: flex; justify-content: space-between; align-items: start; gap: 1rem; margin-bottom: 0.75rem; }
	h2 { font-size: 1.1rem; font-weight: 500; margin: 0; }
	h3 { font-size: 0.85rem; font-weight: 500; margin: 0 0 0.25rem; }
	p { margin: 0 0 0.6rem; font-size: 0.85rem; line-height: 1.45; }
	a { color: var(--clr-text); }
	.close { font-family: var(--font-ui); font-size: 0.68rem; white-space: nowrap; }
	.meta { font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.6; margin: 0.25rem 0 0; }
	button { font-family: var(--font-ui); font-size: 0.68rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--clr-text); cursor: pointer;
		background: rgba(var(--ui-rgb), 0.06); border: 1px solid var(--glass-border); border-radius: 3px; padding: 0.4rem 0.6rem; }
	.chip { margin: 0 0.15rem 0.3rem 0; text-transform: none; }
	.hint { font-size: 0.75rem; opacity: 0.7; }
	.hero { max-width: 420px; margin-bottom: 0.6rem; }
	.col { min-width: 0; }
	dl { margin: 0.75rem 0; font-size: 0.8rem; }
	dt { font-family: var(--font-ui); font-size: 0.56rem; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.55; }
	dd { margin: 0; line-height: 1.35; }
	dl > div { margin-bottom: 0.45rem; break-inside: avoid; }
	ul { margin: 0 0 0.75rem; padding-left: 1.1rem; }
	li { margin: 0.15rem 0; font-size: 0.8rem; line-height: 1.35; }

	/* one desktop screen: picture and summary, facts, features */
	@media (min-width: 900px) {
		dialog { width: min(1240px, calc(100vw - 2rem)); }
		.cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; }
		dl.col { margin: 0; columns: 2; column-gap: 1.25rem; }
		.mine { margin-top: 0.75rem; }
	}
</style>
