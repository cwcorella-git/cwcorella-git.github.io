<script lang="ts">
	import type { PhotoState } from '$lib/photos/photoState.svelte';

	let { photoState, id, source = 'capsule', alt = '' }: { photoState: PhotoState; id: string; source?: 'container' | 'capsule'; alt?: string } = $props();
	let src = $state('');
	let failed = $state(false);
	let el = $state<HTMLElement | undefined>();

	// Decrypt a thumbnail only when it is near the screen: a timeline can hold thousands.
	$effect(() => {
		if (!el || src) return;
		const io = new IntersectionObserver(([hit]) => {
			if (!hit.isIntersecting) return;
			io.disconnect();
			photoState.thumb(id, source).then((u) => (src = u)).catch(() => (failed = true));
		}, { root: el.closest('.page-content'), rootMargin: '600px' });
		io.observe(el);
		return () => io.disconnect();
	});
</script>

<span class="thumb" bind:this={el} class:failed>
	{#if src}<img {src} {alt} loading="lazy" decoding="async" />{:else if failed}<span class="x" title="could not decrypt">×</span>{/if}
</span>

<style>
	.thumb { display: block; width: 100%; aspect-ratio: 1; background: rgba(var(--ui-rgb), 0.07); overflow: hidden; }
	img { width: 100%; height: 100%; object-fit: cover; display: block; }
	.x { display: grid; place-items: center; height: 100%; color: var(--clr-text); opacity: 0.4; font-size: 1.2rem; }
</style>
