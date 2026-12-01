<script lang="ts">
	import { player } from '$lib/music/player.svelte';
	import { stamp } from '$lib/music/queueLogic';

	const t = $derived(player.current);
	const total = $derived(player.duration || t?.durationSec || 0);
	const repeatLabel = $derived({ off: 'repeat off', all: 'repeat all', one: 'repeat one' }[player.repeat]);
</script>

{#if t}
	<div class="bar" role="region" aria-label="music player">
		<div class="meta">
			<span class="title">{t.title || t.orig.name}</span>
			<span class="sub">{t.people.join(', ')}{t.people.length && t.album ? ' · ' : ''}{t.album}</span>
			{#if player.error}<span class="err">{player.error}</span>{/if}
		</div>
		<div class="ctl">
			<button onclick={() => player.toggleShuffle()} aria-pressed={player.shuffle} aria-label="shuffle" class:on={player.shuffle}>⇄</button>
			<button onclick={() => player.prev()} aria-label="previous">⏮</button>
			<button class="go" onclick={() => player.toggle()} aria-label={player.playing ? 'pause' : 'play'} disabled={player.loading}>{player.loading ? '…' : player.playing ? '⏸' : '▶'}</button>
			<button onclick={() => player.next()} aria-label="next">⏭</button>
			<button onclick={() => player.cycleRepeat()} aria-label={repeatLabel} title={repeatLabel} class:on={player.repeat !== 'off'}>{player.repeat === 'one' ? '🔂' : '🔁'}</button>
		</div>
		<div class="seek">
			<span class="time">{stamp(player.position)}</span>
			<input type="range" min="0" max={total || 1} step="1" value={player.position} disabled={!total}
				oninput={(e) => player.seek(+e.currentTarget.value)} aria-label="seek" />
			<span class="time">{stamp(total)}</span>
		</div>
		<input class="vol" type="range" min="0" max="1" step="0.05" value={player.volume} oninput={(e) => player.setVolume(+e.currentTarget.value)} aria-label="volume" />
		<button class="x" onclick={() => player.stop()} aria-label="close player">✕</button>
	</div>
{/if}

<style>
	.bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 420; display: grid; grid-template-columns: minmax(0, 1.2fr) auto minmax(0, 1.6fr) 5rem auto; align-items: center; gap: 0.75rem;
		padding: 0.5rem 0.9rem; padding-bottom: calc(0.5rem + env(safe-area-inset-bottom)); background: rgba(14, 14, 18, 0.96); color: #eee; font-family: var(--font-ui); border-top: 1px solid rgba(255, 255, 255, 0.15); }
	.meta { display: flex; flex-direction: column; min-width: 0; }
	.title { font-size: 0.85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.sub { font-size: 0.7rem; opacity: 0.65; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.err { font-size: 0.7rem; color: #f0a0a0; }
	.ctl { display: flex; align-items: center; gap: 0.15rem; }
	button { background: none; border: 0; color: inherit; min-width: 2.5rem; min-height: 2.5rem; font-size: 1rem; cursor: pointer; opacity: 0.75; }
	button:hover:not(:disabled), button.on { opacity: 1; }
	button.on { text-decoration: underline; }
	.go { font-size: 1.3rem; opacity: 1; }
	.seek { display: flex; align-items: center; gap: 0.5rem; min-width: 0; }
	.seek input { flex: 1; min-width: 0; }
	.time { font-size: 0.7rem; opacity: 0.7; font-variant-numeric: tabular-nums; }
	input[type='range'] { accent-color: currentColor; }
	@media (max-width: 720px) {
		.bar { grid-template-columns: 1fr auto; row-gap: 0.15rem; }
		.seek { grid-column: 1 / -1; order: 3; }
		.vol { display: none; }
		.x { grid-column: 2; grid-row: 1; justify-self: end; }
		.ctl { grid-column: 1 / -1; order: 2; justify-content: center; }
	}
</style>
