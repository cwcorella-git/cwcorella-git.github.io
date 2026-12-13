<script lang="ts">
	let { src, alt }: { src: string | null; alt: string } = $props();
	let failed = $state<string | null>(null);
</script>

{#if src && failed !== src}
	<img {src} {alt} loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror={() => (failed = src)} />
{:else}
	<span class="none" aria-hidden="true">no picture</span>
{/if}

<style>
	img, .none { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: rgba(var(--ui-rgb), 0.08); }
	.none { display: grid; place-items: center; font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.5; }
</style>
