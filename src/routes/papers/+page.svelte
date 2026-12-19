<script lang="ts">
	import { goto } from '$app/navigation';
	import { adminState } from '$lib/admin/state.svelte';
	import { archiveState } from '$lib/admin/archive.svelte';
	import { toast } from '$lib/admin/toast.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import PdfView from '$lib/components/PdfView.svelte';
	import { describePapersError, papersApi } from '$lib/papers/api';
	import { categoriesOf, filterPapers, parseTags, tagsOf, type Paper } from '$lib/papers/logic';

	$effect(() => {
		if (adminState.initialized && !adminState.active && !archiveState.mode) goto('/');
	});

	let papers = $state<Paper[]>([]);
	let status = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
	let error = $state('');
	let query = $state('');
	let category = $state('');
	let tag = $state('');
	let trashed = $state(false);
	let uploading = $state(0);

	let open = $state<Paper | null>(null);
	let blob = $state<Blob | null>(null);
	let draft = $state({ name: '', category: '', tags: '' });

	const shown = $derived(filterPapers(papers, { query, category, tag, trashed }));
	const categories = $derived(categoriesOf(papers));
	const tags = $derived(tagsOf(papers));

	async function load() {
		status = 'loading';
		try {
			papers = await papersApi.list();
			status = 'ready';
		} catch (e) {
			error = describePapersError(e);
			status = 'error';
		}
	}
	$effect(() => {
		if (adminState.active && status === 'idle') load();
		// Logged out: keep nothing on screen or in memory.
		if (!adminState.active) { papers = []; open = null; blob = null; status = 'idle'; }
	});

	// Only the viewer scrolls while it is open, as the photo lightbox does.
	$effect(() => {
		if (!open) return;
		document.documentElement.style.overflow = document.body.style.overflow = 'hidden';
		return () => (document.documentElement.style.overflow = document.body.style.overflow = '');
	});

	const replace = (p: Paper) => (papers = papers.map((x) => (x.id === p.id ? p : x)));

	async function view(p: Paper) {
		open = p;
		blob = null;
		draft = { name: p.name, category: p.category, tags: p.tags.join(', ') };
		if (!p.viewable) return;
		try {
			const b = await papersApi.file(p.id, 'view');
			if (open?.id === p.id) blob = b;
		} catch (e) {
			toast.error(describePapersError(e));
		}
	}

	async function change(body: Parameters<typeof papersApi.edit>[1]) {
		if (!open) return;
		try {
			const p = await papersApi.edit(open.id, body);
			replace(p);
			if (body.deleted !== undefined) open = null;
			else { open = p; toast.success('saved'); }
		} catch (e) {
			toast.error(describePapersError(e));
		}
	}

	async function save() {
		if (!open) return;
		try {
			const url = URL.createObjectURL(await papersApi.file(open.id, 'original'));
			const a = document.createElement('a');
			a.href = url;
			a.download = open.name;
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 30_000);
		} catch (e) {
			toast.error(describePapersError(e));
		}
	}

	async function add(files: FileList | null) {
		for (const file of [...(files ?? [])]) {
			uploading += 1;
			try {
				const { paper, duplicate } = await papersApi.upload(file, category);
				papers = [...papers.filter((x) => x.id !== paper.id), paper];
				if (duplicate) toast.success('already stored');
			} catch (e) {
				toast.error(describePapersError(e));
			}
			uploading -= 1;
		}
	}
</script>

<svelte:head><title>papers</title></svelte:head>
<svelte:window onkeydown={(e) => e.key === 'Escape' && (open = null)} />

{#if adminState.active}
	<main class="page">
		<div class="inner">
			<div class="bar">
				<input class="field grow" type="search" placeholder="search names and tags" bind:value={query} />
				<select class="field" bind:value={category} aria-label="category">
					<option value="">all categories</option>
					{#each categories as [name, n] (name)}<option value={name}>{name} ({n})</option>{/each}
				</select>
				{#if tags.length}
					<select class="field" bind:value={tag} aria-label="tag">
						<option value="">all tags</option>
						{#each tags as t (t)}<option value={t}>{t}</option>{/each}
					</select>
				{/if}
				<label class="btn">
					{uploading ? `adding ${uploading}…` : 'add'}
					<input type="file" multiple hidden accept=".pdf,.docx,.doc,.odt,.html,.txt,.png,.jpg,.jpeg"
						onchange={(e) => { add(e.currentTarget.files); e.currentTarget.value = ''; }} />
				</label>
				<button class="btn" class:on={trashed} onclick={() => (trashed = !trashed)}>trash</button>
			</div>

			{#if status === 'loading'}
				<Skeleton count={6} label="loading papers" />
			{:else if status === 'error'}
				<p class="note">{error} <button class="btn" onclick={load}>retry</button></p>
			{:else if status === 'ready'}
				<p class="note">{shown.length} {shown.length === 1 ? 'paper' : 'papers'}</p>
				<ul>
					{#each shown as p (p.id)}
						<li>
							<button class="row" onclick={() => view(p)}>
								<span class="name">{p.name}</span>
								<span class="meta">{[p.category, ...p.tags].filter(Boolean).join(' · ')}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</main>

	{#if open}
		<div class="overlay" role="dialog" aria-modal="true" aria-label={open.name}>
			<div class="sheet">
				<div class="bar">
					<span class="title">{open.name}</span>
					<button class="btn light" onclick={save}>save copy</button>
					<button class="btn light" onclick={() => (open = null)}>close</button>
				</div>
				<form class="bar" onsubmit={(e) => { e.preventDefault(); change({ name: draft.name, category: draft.category, tags: parseTags(draft.tags) }); }}>
					<input class="field light grow" aria-label="name" bind:value={draft.name} />
					<input class="field light" aria-label="category" placeholder="category" list="paper-categories" bind:value={draft.category} />
					<datalist id="paper-categories">{#each categories as [name] (name)}<option value={name}></option>{/each}</datalist>
					<input class="field light" aria-label="tags" placeholder="tags, comma separated" bind:value={draft.tags} />
					<button class="btn light" type="submit">keep changes</button>
					<button class="btn light" type="button" onclick={() => change({ deleted: !open?.deletedAt })}>{open.deletedAt ? 'restore' : 'to trash'}</button>
				</form>
				<div class="doc">
				{#if open.also.length}
					<p class="also">also filed as: {open.also.map((a) => `${a.category}/${a.name}`).join(', ')}</p>
				{/if}
				{#if !open.viewable}
					<p class="also">No viewing copy of this file. Save a copy to open it.</p>
				{:else if blob}
					<PdfView {blob} />
				{:else}
					<p class="also">fetching…</p>
				{/if}
				</div>
			</div>
		</div>
	{/if}
{/if}

<style>
	.page { min-height: 100vh; padding-top: 4rem; }
	.inner {
		position: relative; z-index: 1; max-width: 900px; margin: 0 auto; padding: 2rem 1.25rem 5rem;
		background: var(--glass-bg); backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur);
		border: 1px solid var(--glass-border);
	}
	.bar { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-bottom: 0.75rem; }
	.grow { flex: 1 1 12rem; }
	.field, .btn {
		font-family: var(--font-ui); font-size: 0.75rem; color: var(--clr-text); min-height: 2.5rem; min-width: 0;
		background: rgba(var(--ui-rgb), 0.06); border: 1px solid var(--glass-border); border-radius: 3px; padding: 0.4rem 0.7rem;
	}
	.btn { cursor: pointer; display: inline-flex; align-items: center; }
	.btn.on { background: rgba(var(--ui-rgb), 0.18); }
	.note, .meta { font-family: var(--font-ui); font-size: 0.65rem; color: var(--clr-text); opacity: 0.65; }
	ul { list-style: none; margin: 0; padding: 0; }
	.row {
		display: flex; flex-direction: column; gap: 0.15rem; width: 100%; text-align: left; cursor: pointer;
		background: none; border: 0; border-top: 1px solid var(--glass-border); padding: 0.65rem 0.25rem;
	}
	.name { font-family: var(--font-ui); font-size: 0.82rem; color: var(--clr-text); overflow-wrap: anywhere; }
	.overlay { position: fixed; inset: 0; z-index: 500; background: rgba(0, 0, 0, 0.92); color-scheme: dark; }
	.sheet { max-width: 900px; height: 100%; box-sizing: border-box; margin: 0 auto; padding: 0.75rem 0.75rem 0; display: flex; flex-direction: column; }
	.doc { flex: 1; min-height: 12rem; overflow-y: auto; overscroll-behavior: contain; }
	.light { color: #fff; border-color: rgba(255, 255, 255, 0.3); background: rgba(255, 255, 255, 0.08); }
	.title, .also { font-family: var(--font-ui); font-size: 0.75rem; color: #fff; overflow-wrap: anywhere; }
	.title { flex: 1 1 10rem; }
	.also { opacity: 0.7; }
</style>
