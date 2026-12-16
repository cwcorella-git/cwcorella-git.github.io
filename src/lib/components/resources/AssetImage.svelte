<script lang="ts">
	// `thumb` is our own small copy (cards); `src` is the store's original (details, and the fallback).
	let { src, thumb = null, alt }: { src: string | null; thumb?: string | null; alt: string } = $props();
	let failed = $state<string | null>(null);
	let thumbFailed = $state<string | null>(null);
	const shown = $derived(thumb && thumbFailed !== thumb ? thumb : src);
</script>

{#if shown && failed !== shown}
	<img
		src={shown}
		{alt}
		loading="lazy"
		decoding="async"
		referrerpolicy="no-referrer"
		onerror={() => (shown === thumb ? (thumbFailed = thumb) : (failed = shown))}
	/>
{:else}
	<span class="none" aria-hidden="true">no picture</span>
{/if}

<style>
	img, .none { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: rgba(var(--ui-rgb), 0.08); }
	.none { display: grid; place-items: center; font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.5; }
</style>
