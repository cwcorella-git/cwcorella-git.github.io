<script lang="ts">
	import { player } from '$lib/music/player.svelte';
	import { stamp } from '$lib/music/queueLogic';

	const t = $derived(player.current);
	const total = $derived(player.duration || t?.durationSec || 0);
	let open = $state(false);
	const ids = $derived(player.queue.ids);
	const at = $derived(player.queue.index);
	const repeatLabel = $derived({ off: 'repeat off', all: 'repeat all', one: 'repeat one' }[player.repeat]);
</script>

{#if t}
	{#if open}
		<div class="queue" role="region" aria-label="queue">
			<header><span>queue · {ids.length - at - 1} up next</span>
				<button onclick={() => player.clearUpcoming()} disabled={at >= ids.length - 1}>clear up next</button>
				<button onclick={() => (open = false)} aria-label="close queue">✕</button></header>
			<ol>
				{#each ids as id, i (id + ':' + i)}
					{@const q = player.track(id)}
					<li class:now={i === at} class:past={i < at}>
						<button class="qt" onclick={() => player.jump(i)}>
							<span class="qn">{i === at ? '▶' : i + 1}</span>
							<span class="qm"><span class="title">{q?.title || q?.orig.name || '…'}</span><span class="sub">{q?.people.join(', ') ?? ''}</span></span>
						</button>
						<button onclick={() => player.move(i, i - 1)} disabled={i === 0} aria-label="move up">↑</button>
						<button onclick={() => player.move(i, i + 1)} disabled={i === ids.length - 1} aria-label="move down">↓</button>
						<button onclick={() => player.remove(i)} aria-label="remove from queue">✕</button>
					</li>
				{/each}
			</ol>
		</div>
	{/if}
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
			<button onclick={() => (open = !open)} aria-pressed={open} aria-label="queue" class:on={open} title="queue">☰</button>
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
	.queue { position: fixed; left: 0; right: 0; bottom: 4.2rem; max-height: 55vh; z-index: 419; display: flex; flex-direction: column; background: rgba(14, 14, 18, 0.98); color: #eee; font-family: var(--font-ui); border-top: 1px solid rgba(255, 255, 255, 0.15); }
	.queue header { display: flex; align-items: center; gap: .5rem; padding: .3rem .9rem; font-size: .75rem; }
	.queue header span { flex: 1; opacity: .75; }
	.queue header button { font-size: .75rem; }
	.queue ol { list-style: none; margin: 0; padding: 0; overflow-y: auto; overscroll-behavior: contain; }
	.queue li { display: flex; align-items: center; }
	.queue li.past { opacity: .5; }
	.queue li.now { background: rgba(255, 255, 255, 0.08); }
	.qt { flex: 1; display: flex; gap: .6rem; align-items: center; text-align: left; min-width: 0; padding-left: .9rem; }
	.qn { width: 1.5rem; font-size: .7rem; opacity: .7; text-align: right; }
	.qm { display: flex; flex-direction: column; min-width: 0; }
	@media (max-width: 720px) {
		.queue { bottom: 7.2rem; }
		.bar { grid-template-columns: 1fr auto; row-gap: 0.15rem; }
		.seek { grid-column: 1 / -1; order: 3; }
		.vol { display: none; }
		.x { grid-column: 2; grid-row: 1; justify-self: end; }
		.ctl { grid-column: 1 / -1; order: 2; justify-content: center; }
	}
</style>
