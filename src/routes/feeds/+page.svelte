<script lang="ts">
	import data from '$lib/feeds.json';
	import { itemsFor, ago, safeUrl, type FeedSnapshot } from '$lib/feedsLogic';

	const snap = data as FeedSnapshot;
	let folder = $state('');
	let items = $derived(itemsFor(snap, folder));
	const updated = snap.generated ? new Date(snap.generated * 1000).toLocaleString() : '';
	const now = Math.floor(Date.now() / 1000);
</script>

<svelte:head>
	<title>feeds · cwcorella</title>
</svelte:head>

<div class="page" role="main">
	<div class="inner" data-glass>
		<div class="top">
			<select class="sel" bind:value={folder} aria-label="folder">
				<option value="">All</option>
				{#each snap.folders as f (f.name)}<option value={f.name}>{f.name}</option>{/each}
			</select>
			{#if updated}<span class="meta">snapshot {updated}</span>{/if}
		</div>
		<ul class="list">
			{#each items as it (it.url + it.published + it.title)}
				<li>
					{#if safeUrl(it.url)}<a href={safeUrl(it.url)} target="_blank" rel="noopener noreferrer">{it.title}</a>{:else}<span>{it.title}</span>{/if}
					<div class="meta">{[it.feed, folder ? '' : it.folder, ago(now, it.published)].filter(Boolean).join(' · ')}</div>
				</li>
			{/each}
		</ul>
		{#if !items.length}<p class="empty">nothing here yet.</p>{/if}
	</div>
</div>

<style>
	.page { min-height: 100vh; padding-top: 4rem; }
	.inner {
		position: relative; z-index: 1; max-width: 760px; margin: 0 auto; padding: 3rem 2rem 6rem;
		background: var(--glass-bg);
		backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur);
		border: 1px solid var(--glass-border); box-shadow: var(--glass-edge, none);
		will-change: background, border-color;
		color: var(--clr-text);
	}
	.top { display: flex; align-items: center; gap: 1rem; margin-bottom: 1.5rem; }
	.sel {
		background: none; border: 1px solid rgba(var(--ui-rgb), 0.28); color: var(--clr-text);
		font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.1em; text-transform: uppercase;
		height: 1.75rem; padding: 0 0.5rem; cursor: pointer;
	}
	.list { list-style: none; margin: 0; padding: 0; }
	li { padding: 0.65rem 0; border-top: 1px solid var(--glass-border); }
	li a { color: var(--clr-text); font-weight: 500; text-decoration: underline; text-underline-offset: 2px; }
	.meta { font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.5; }
	.empty { font-family: var(--font-ui); font-size: 0.72rem; opacity: 0.55; }
	@media (max-width: 480px) {
		.page { padding-top: 4.5rem; }
		.inner { padding: 1.5rem 1.25rem 4rem; }
	}
</style>
