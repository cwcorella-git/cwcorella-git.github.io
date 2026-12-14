<script lang="ts">
	import type { UploadQueue } from '$lib/photos/uploadQueue.svelte';
	import type { Collection } from '$lib/photos/collections';
	import { acceptFor } from '$lib/photos/containerLogic';
	import { filesFromDrop } from '$lib/photos/dropFiles';
	import { toast } from '$lib/admin/toast.svelte';

	// Why uploads cannot work right now (container unreachable, not deployed...), or ''.
	let { uploadQueue, coll, disabledReason = '', prominent = false }: { uploadQueue: UploadQueue; coll: Collection; disabledReason?: string; prominent?: boolean } = $props();

	let input = $state<HTMLInputElement | undefined>();
	let over = $state(false);
	let dragging = $state(false); // anything being dragged over the window

	function addFiles(files: File[]) {
		if (disabledReason) return;
		const rejected = uploadQueue.add(files);
		if (rejected.length) {
			const some = rejected.slice(0, 3).map((r) => `${r.name} (${r.reason})`).join(', ');
			toast.error(`${rejected.length} skipped: ${some}${rejected.length > 3 ? '…' : ''}`);
		}
	}

	const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
	function windowOver(e: DragEvent) { if (hasFiles(e)) { e.preventDefault(); dragging = true; } }
	function windowLeave(e: DragEvent) { if (!e.relatedTarget) { dragging = false; over = false; } }
	async function windowDrop(e: DragEvent) {
		if (!hasFiles(e)) return;
		e.preventDefault(); dragging = false; over = false;
		if (e.dataTransfer) addFiles(await filesFromDrop(e.dataTransfer));
	}
	function chosen() {
		if (!input?.files) return;
		addFiles([...input.files]);
		input.value = ''; // so choosing the same files again still fires
	}
	function warnOnLeave(e: BeforeUnloadEvent) { if (uploadQueue.active) { e.preventDefault(); e.returnValue = ''; } }

	const counts = $derived(uploadQueue.counts);
	const total = $derived(uploadQueue.items.length);
	const finished = $derived(counts.done + counts.duplicate);
	// Show the rows that need attention; the long tail of finished rows is just a count.
	const rows = $derived(uploadQueue.items.filter((i) => i.status !== 'done' && i.status !== 'duplicate').slice(0, 8));
</script>

<svelte:window ondragover={windowOver} ondragleave={windowLeave} ondrop={windowDrop} onbeforeunload={warnOnLeave} />

<div class="zone" class:prominent class:over class:disabled={!!disabledReason}
	role="button" tabindex="0" aria-disabled={!!disabledReason}
	onclick={() => !disabledReason && input?.click()}
	onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && !disabledReason && input?.click()}
	ondragenter={() => (over = true)}>
	{#if disabledReason}
		<p class="main">uploads unavailable</p>
		<p class="sub">{disabledReason}</p>
	{:else}
		<p class="main">drop {coll.many}{coll.kind === 'image' ? ', videos' : ''} or a whole folder here</p>
		<p class="sub">or tap to choose · full quality, stored in your private container, not the site</p>
	{/if}
	<input bind:this={input} type="file" multiple accept={acceptFor(coll.kind)} onchange={chosen} hidden />
</div>

{#if dragging && !disabledReason}
	<div class="veil" aria-hidden="true"><p>drop to add to the container</p></div>
{/if}

{#if total > 0}
	<div class="queue" aria-live="polite">
		<p class="summary">
			{finished} of {total} stored{counts.duplicate ? ` · ${counts.duplicate} already there` : ''}{counts.uploading + counts.queued ? ` · ${counts.uploading + counts.queued} to go` : ''}{counts.error ? ` · ${counts.error} failed` : ''}
			{#if counts.error}<button class="link" onclick={() => uploadQueue.retryAll()}>retry failed</button>{/if}
			{#if finished}<button class="link" onclick={() => uploadQueue.clearFinished()}>clear done</button>{/if}
		</p>
		{#each rows as it (it.key)}
			<div class="row" class:err={it.status === 'error'}>
				<span class="name">{it.name}</span>
				{#if it.status === 'error'}
					<span class="msg">{it.error}</span>
					<button class="link" onclick={() => uploadQueue.retry(it.key)}>retry</button>
				{:else}
					<span class="bar"><span style="width: {Math.round(it.progress * 100)}%"></span></span>
				{/if}
			</div>
		{/each}
	</div>
{/if}

<style>
	.zone {
		border: 1px dashed var(--glass-border); border-radius: 3px; cursor: pointer;
		padding: 0.9rem 1rem; margin-bottom: 1rem; text-align: center;
		background: rgba(var(--ui-rgb), 0.04); color: var(--clr-text);
		transition: background 0.15s, border-color 0.15s;
	}
	.zone.prominent { padding: 3rem 1rem; }
	.zone.over, .zone:hover { background: rgba(var(--ui-rgb), 0.12); border-color: currentColor; }
	.zone.disabled { cursor: default; opacity: 0.7; }
	.zone.disabled:hover { background: rgba(var(--ui-rgb), 0.04); border-color: var(--glass-border); }
	.main { margin: 0; font-family: var(--font-ui); font-size: 0.78rem; letter-spacing: 0.08em; }
	.prominent .main { font-size: 1rem; }
	.sub { margin: 0.3rem 0 0; font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.05em; opacity: 0.6; }

	.veil { position: fixed; inset: 0; z-index: 450; background: rgba(8, 8, 10, 0.75); display: grid; place-items: center; pointer-events: none; }
	.veil p { color: #fff; font-family: var(--font-ui); font-size: 1.2rem; letter-spacing: 0.1em; border: 2px dashed #fff; padding: 2rem 3rem; margin: 0; }

	.queue { margin: 0 0 1.25rem; font-family: var(--font-ui); font-size: 0.68rem; letter-spacing: 0.04em; color: var(--clr-text); }
	.summary { margin: 0 0 0.4rem; }
	.row { display: flex; align-items: center; gap: 0.6rem; padding: 0.2rem 0; }
	.name { flex: 0 1 14rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: 0.85; }
	.bar { flex: 1; height: 4px; background: rgba(var(--ui-rgb), 0.15); border-radius: 2px; overflow: hidden; }
	.bar span { display: block; height: 100%; background: currentColor; transition: width 0.15s; }
	.row.err { color: var(--clr-danger, #e88); }
	.msg { flex: 1; font-size: 0.62rem; }
	.link { background: none; border: 0; padding: 0.25rem 0.4rem; margin-left: 0.4rem; cursor: pointer; text-decoration: underline; color: inherit; font: inherit; }
</style>
