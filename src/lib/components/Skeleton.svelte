<script lang="ts">
	// Placeholder drawn while data loads. Shapes mirror the real content so the page doesn't jump when it arrives.
	//   rows  one-line list rows (music, links, journals, papers, library)
	//   tiles square thumbnails in the same grid as the media pages
	let { kind = 'rows', count = 10, label = 'loading' }: { kind?: 'rows' | 'tiles'; count?: number; label?: string } = $props();
</script>

<div class="sk {kind}" role="status" aria-label={label} aria-busy="true">
	{#each { length: count } as _, i (i)}
		<span class="bit" style:--w={kind === 'rows' ? `${62 + ((i * 37) % 33)}%` : null}></span>
	{/each}
</div>

<style>
	.sk.rows { display: flex; flex-direction: column; gap: 0.3rem; }
	.sk.rows .bit { height: 2.4rem; width: var(--w, 80%); }
	.sk.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 4px; }
	.sk.tiles .bit { aspect-ratio: 1; }
	.bit {
		display: block;
		border-radius: 3px;
		background: linear-gradient(90deg, rgba(var(--ui-rgb, 128, 128, 128), 0.07) 25%, rgba(var(--ui-rgb, 128, 128, 128), 0.14) 50%, rgba(var(--ui-rgb, 128, 128, 128), 0.07) 75%);
		background-size: 300% 100%;
		animation: sk-shimmer 1.6s ease-in-out infinite;
	}
	@keyframes sk-shimmer { from { background-position: 100% 0; } to { background-position: 0 0; } }
	@media (prefers-reduced-motion: reduce) { .bit { animation: none; } }
</style>
