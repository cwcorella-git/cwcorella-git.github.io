<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { parseUrl, type AssetsUrl } from '$lib/assetsLogic';
	import AssetsTab from '$lib/components/resources/AssetsTab.svelte';
	import LinksTab from '$lib/components/resources/LinksTab.svelte';

	// The query string is read after navigation only: the page is prerendered without one.
	let url = $state.raw<AssetsUrl>(parseUrl(new URLSearchParams()));
	afterNavigate(({ to }) => { if (to) url = parseUrl(to.url.searchParams); });
</script>

<svelte:head>
	<title>resources · cwcorella</title>
</svelte:head>

<div class="page" role="main">
	<div class="inner wide" data-glass>
		<nav class="tabs" aria-label="resource collections">
			<a href="/resources" class:on={url.tab === 'links'} data-sveltekit-noscroll>links</a>
			<a href="/resources?tab=assets" class:on={url.tab === 'assets'} data-sveltekit-noscroll>game assets</a>
		</nav>
		{#if url.tab === 'assets'}
			<AssetsTab {url} />
		{:else}
			<LinksTab />
		{/if}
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
	.inner.wide { max-width: 1240px; }
	.tabs { display: flex; gap: 1.25rem; margin-bottom: 1.25rem; font-family: var(--font-ui); font-size: 0.7rem; letter-spacing: 0.1em; text-transform: uppercase; }
	.tabs a { color: var(--clr-text); text-decoration: none; opacity: 0.55; padding-bottom: 0.25rem; }
	.tabs a.on { opacity: 1; border-bottom: 1px solid currentColor; }
	@media (max-width: 480px) {
		.page { padding-top: 4.5rem; }
		.inner { padding: 1.5rem 1.25rem 4rem; }
	}
</style>
