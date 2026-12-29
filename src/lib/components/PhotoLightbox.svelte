<script lang="ts">
	import { dateFacts, UNDATED_TAG } from '$lib/photos/containerLogic';
	import { onDestroy } from 'svelte';
	import { toast } from '$lib/admin/toast.svelte';
	import type { PhotoState } from '$lib/photos/photoState.svelte';
	import type { Collection } from '$lib/photos/collections';
	import { describeDate, formatBytes, SOURCE_LABEL, suggestEditTags, completeEditTag, type PhotoEntry } from '$lib/photos/photosLogic';
	import { formFromEntry, payloadFromForm, isVideoName, type EditForm } from '$lib/photos/containerLogic';
	import { describeContainerError } from '$lib/photos/containerApi';
	import { ApiError } from '$lib/library/api';
	import { previewPromote, promotePhoto, type Preview, type Step } from '$lib/photos/promote';
	import { browserDeps } from '$lib/photos/promoteDeps';
	import { credits, dollars, usdFor } from '$lib/photos/promoteLogic';

	// `flat` is the filtered timeline in order, so arrows walk what you are looking at.
	let { photoState, coll, flat, openId = $bindable(), editing = $bindable(false), marks, onMark, onTag, knownTags = [] }: {
		photoState: PhotoState; coll: Collection; flat: PhotoEntry[]; openId: string | null; onTag: (tag: string) => void;
		editing?: boolean; marks: { key: string; tag: string }[]; onMark: (tag: string) => void;
		/** every tag in this collection with its count, offered while editing so a tag is reused, not respelled */
		knownTags?: [string, number][];
	} = $props();

	const openIndex = $derived(openId ? flat.findIndex((e) => e.id === openId) : -1);
	const current = $derived<PhotoEntry | null>(openIndex >= 0 ? flat[openIndex] : null);
	const editable = $derived(current?.source === 'container');
	const video = $derived(!!current && isVideoName(current.orig.name));
	let videoUrl = $state('');
	let videoFailed = $state(false);

	let fullUrl = $state('');
	let fullState = $state<'idle' | 'loading' | 'error'>('idle');
	let fullError = $state('');
	let thumbUrl = $state('');
	let heldUrl = ''; // plain (not $state): the effect below must not depend on what it writes
	let ctl: AbortController | null = null;

	$effect(() => {
		const e = current;
		ctl?.abort();
		if (heldUrl) { URL.revokeObjectURL(heldUrl); heldUrl = ''; }
		fullUrl = ''; thumbUrl = '';
		editing = false; confirming = false; formError = '';
		promoteOpen = false; promoteError = '';
		videoUrl = ''; videoFailed = false;
		if (!e) { fullState = 'idle'; return; }
		if (coll.kind === 'audio') { fullState = 'idle'; return; } // sound has no picture to fetch
		photoState.thumb(e.id, e.source ?? 'capsule').then((u) => { if (current?.id === e.id) thumbUrl = u; }).catch(() => {});
		if (isVideoName(e.orig.name) && e.source === 'container') {
			fullState = 'idle';
			photoState.stream(e.id).then((u) => { if (current?.id === e.id) videoUrl = u; }).catch((err) => { if (current?.id === e.id) { fullState = 'error'; fullError = errText(err); } });
			return;
		}
		fullState = 'loading'; fullError = '';
		const mine = (ctl = new AbortController());
		photoState.display(e, mine.signal).then(
			(u) => { if (mine.signal.aborted) URL.revokeObjectURL(u); else { heldUrl = u; fullUrl = u; fullState = 'idle'; } },
			(err) => { if (!mine.signal.aborted) { fullState = 'error'; fullError = err instanceof Error ? err.message : String(err); } }
		);
		return () => mine.abort();
	});

	function step(d: number) {
		const n = flat[openIndex + d];
		if (n) openId = n.id;
	}
	function onKey(ev: KeyboardEvent) {
		if (!openId) return;
		const typing = ev.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|VIDEO)$/.test(ev.target.tagName);
		if (ev.key === 'Escape') { ev.preventDefault(); if (editing) editing = false; else openId = null; }
		else if (!typing && ev.key === 'ArrowRight') step(1);
		else if (!typing && ev.key === 'ArrowLeft') step(-1);
	}

	let downloading = $state(false);
	async function downloadOriginal(e: PhotoEntry) {
		downloading = true;
		try {
			if (isVideoName(e.orig.name) && e.source === 'container') {
				// gigabytes: let the browser save it straight from the service
				const a = document.createElement('a');
				a.href = await photoState.stream(e.id, true); a.click();
				return;
			}
			const bytes = await photoState.original(e);
			const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
			const a = document.createElement('a');
			a.href = url; a.download = e.orig.name; a.click();
			setTimeout(() => URL.revokeObjectURL(url), 10_000);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : 'download failed');
		} finally { downloading = false; }
	}

	// ── editing (container photos only) ──
	let form = $state<EditForm | null>(null);
	let formError = $state('');
	let saving = $state(false);
	let confirming = $state(false);

	function startEdit(e: PhotoEntry) {
		form = formFromEntry(e, photoState.raw(e.id)?.user?.manualDate);
		formError = ''; editing = true;
	}
	async function save(e: PhotoEntry) {
		if (!form) return;
		const p = payloadFromForm(form);
		if (!p.ok) { formError = p.error; return; }
		saving = true; formError = '';
		try { await photoState.save(e.id, p.body); editing = false; toast.success('saved'); }
		catch (err) { formError = err instanceof Error ? err.message : 'save failed'; }
		finally { saving = false; }
	}
	async function trash(e: PhotoEntry) {
		try {
			const at = openIndex;
			await photoState.trash(e.id);
			toast.success('moved to the container trash (the file is kept)');
			// stay in place: the next photo slides into this index, else close
			const next = flat[at + 1] ?? flat[at - 1];
			openId = next && next.id !== e.id ? next.id : null;
		} catch (err) { toast.error(err instanceof Error ? err.message : 'could not remove'); }
	}

	// ── promote to Arweave (container photos not yet sealed) ──
	let promoteOpen = $state(false);
	let preview = $state<Preview | null>(null);
	let previewing = $state(false);
	let promoting = $state(false);
	let promoteStep = $state<Step | ''>('');
	let promoteError = $state('');

	const errText = (err: unknown) => (err instanceof Error && err.name !== 'Error' ? describeContainerError(err) : err instanceof Error ? err.message : String(err));

	async function openPromote(e: PhotoEntry) {
		promoteOpen = true; preview = null; promoteError = ''; previewing = true;
		try { preview = await previewPromote(e, await browserDeps(coll, photoState)); }
		catch (err) {
			// The photo routes exist on the live service before the Arweave routes do; say which one is missing.
			promoteError = err instanceof ApiError && err.status === 404
				? 'The library service does not have Arweave upload yet. It needs updating on the workstation first.'
				: errText(err);
		}
		finally { previewing = false; }
	}
	async function doPromote(e: PhotoEntry) {
		promoting = true; promoteError = '';
		try {
			const { entry, raw } = await promotePhoto(e, await browserDeps(coll, photoState), (s) => (promoteStep = s));
			photoState.applyPromoted(raw, entry);
			toast.success('sealed to Arweave');
		} catch (err) { promoteError = errText(err); }
		finally { promoting = false; promoteStep = ''; }
	}
	const canPromote = $derived(!!preview && preview.wallet.configured && preview.enough !== false && !promoting && !previewing);
	const balanceNote = (p: Preview) => {
		if (p.wallet.balanceWinc === undefined) return '';
		const usd = dollars(usdFor(p.wallet.balanceWinc, { winc: p.winc, usd: p.usd }));
		return `${credits(p.wallet.balanceWinc)} credits${usd ? ' ≈ ' + usd : ''}`;
	};

	const editTagHints = $derived(editing && form ? suggestEditTags(form.tags, knownTags) : []);
	const cameraText = (e: PhotoEntry) => [e.camera?.make, e.camera?.model, e.camera?.lens].filter(Boolean).join(' · ');
	const title = (e: PhotoEntry) => e.title || e.caption || e.orig.name;
	const where = (e: PhotoEntry) => e.ar ? 'sealed to Arweave' : e.source === 'container' ? 'in the container only · not on Arweave yet' : 'sealed capsule';

	// One scrollbar, not two: while the lightbox is open the page behind must not scroll.
	let locked = false;
	const lock = (on: boolean) => {
		if (on === locked || typeof document === 'undefined') return;
		locked = on;
		document.documentElement.style.overflow = on ? 'hidden' : '';
		document.body.style.overflow = on ? 'hidden' : '';
	};
	$effect(() => { lock(!!current); });
	onDestroy(() => lock(false));
</script>

<svelte:window onkeydown={onKey} />

{#if current}
	<div class="lb" role="dialog" aria-modal="true" aria-label={coll.one}>
		<div class="lb-top">
			<button class="lb-btn" onclick={() => (openId = null)} aria-label="close">✕</button>
			<span class="lb-pos">{openIndex + 1} / {flat.length}</span>
			<span class="lb-sp"></span>
			<button class="lb-btn" onclick={() => step(-1)} disabled={openIndex <= 0} aria-label="previous">‹</button>
			<button class="lb-btn" onclick={() => step(1)} disabled={openIndex >= flat.length - 1} aria-label="next">›</button>
		</div>
		<div class="lb-body" class:solo={coll.kind !== 'image'}>
			{#if coll.kind === 'image'}<div class="lb-img">
				{#if videoUrl && !videoFailed}
					<!-- svelte-ignore a11y_media_has_caption -->
					<video src={videoUrl} poster={thumbUrl} controls playsinline preload="metadata" onerror={() => (videoFailed = true)}></video>
				{:else if fullUrl}
					<img src={fullUrl} alt={title(current)} />
				{:else if thumbUrl}
					<img src={thumbUrl} alt={title(current)} class="blur" />
				{/if}
				{#if videoFailed}<p class="lb-note err">this browser cannot play this video; download the original instead</p>{/if}
				{#if fullState === 'loading'}<p class="lb-note">loading full copy…</p>{/if}
				{#if fullState === 'error'}<p class="lb-note err">full copy unavailable: {fullError}</p>{/if}
			</div>{/if}
			<aside class="lb-info">
				{#if editing && form}
					<h2>edit</h2>
					<label>title <input bind:value={form.title} maxlength="200" /></label>
					<label>caption <input bind:value={form.caption} maxlength="500" /></label>
					<label>note <textarea rows="5" bind:value={form.note} maxlength="8000"></textarea></label>
					<label>tags <span class="hint">comma separated</span> <input bind:value={form.tags} placeholder="family, lake, 1998" autocomplete="off" /></label>
					{#if editTagHints.length}
						<div class="hints" aria-label="existing tags">
							{#each editTagHints as [t, n] (t)}
								<button type="button" class="chip" onclick={() => form && (form.tags = completeEditTag(form.tags, t))}>{t} <span class="n">{n}</span></button>
							{/each}
						</div>
					{/if}
					<label>people <span class="hint">comma separated</span> <input bind:value={form.people} /></label>
					<label>album <input bind:value={form.album} /></label>
					<label>place <input bind:value={form.place} /></label>
					<label>date <span class="hint">1998 · 1998-07 · 1998-07-04 · empty = use the camera/file date</span> <input bind:value={form.date} placeholder="1998-07" /></label>
					{#if photoState.raw(current.id)}
						<p class="hint">in the file: {dateFacts(photoState.raw(current.id)!).map((f) => `${f.label} ${f.value}`).join(' · ')}. The <code>{UNDATED_TAG}</code> tag overrides all of these and the date above.</p>
					{/if}
					<label>by <span class="hint">who took it, if not you</span> <input bind:value={form.author} /></label>
					<label>source link <input bind:value={form.sourceUrl} placeholder="https://" /></label>
					<label class="check"><input type="checkbox" bind:checked={form.favorite} /> favourite</label>
					{#if formError}<p class="ferr">{formError}</p>{/if}
					<div class="btns">
						<button class="btn" onclick={() => save(current)} disabled={saving}>{saving ? 'saving…' : 'save'}</button>
						<button class="btn" onclick={() => (editing = false)} disabled={saving}>cancel</button>
					</div>
				{:else}
					<h2>{title(current)}</h2>
					<p class="when">{describeDate(current)} <span class="src">{current.tags.includes(UNDATED_TAG) ? 'file dates ignored' : SOURCE_LABEL[current.dateSource]}{current.precision && current.precision !== 'exact' ? ` · ${current.precision} precision` : ''}</span></p>
					{#if photoState.raw(current.id)}
						<dl class="dates" aria-label="dates in the file">
							{#each dateFacts(photoState.raw(current.id)!) as f (f.label)}<dt>{f.label}</dt><dd>{f.value}</dd>{/each}
						</dl>
					{/if}
					{#if current.caption && current.title}<p class="caption">{current.caption}</p>{/if}
					{#if current.note}<p class="note">{current.note}</p>{/if}
					{#if current.place}<p class="kv"><b>place</b> {current.place}</p>{/if}
					{#if current.people.length}<p class="kv"><b>people</b> {current.people.join(', ')}</p>{/if}
					{#if current.album}<p class="kv"><b>album</b> {current.album}</p>{/if}
					{#if current.author}<p class="kv"><b>by</b> {current.author}</p>{/if}
					{#if current.sourceUrl}<p class="kv"><b>source</b> <a href={current.sourceUrl} target="_blank" rel="noopener noreferrer">{current.sourceUrl}</a></p>{/if}
					{#if current.tags.length}
						<div class="chips">
							{#each current.tags as t (t)}
								<button class="chip" onclick={() => { onTag(t); openId = null; }}>{t}</button>
							{/each}
						</div>
					{/if}
					{#if editable && marks.length}
						<div class="chips" role="group" aria-label="mark">
							{#each marks as m (m.tag)}
								<button class="chip" aria-pressed={current.tags.includes(m.tag)} onclick={() => onMark(m.tag)} title={'key ' + m.key}>{current.tags.includes(m.tag) ? '✓ ' : ''}{m.tag} ({m.key})</button>
							{/each}
						</div>
					{/if}
					{#if cameraText(current)}<p class="kv"><b>camera</b> {cameraText(current)}</p>{/if}
					<p class="kv"><b>original</b> {current.orig.name}{current.orig.width ? ` · ${current.orig.width}×${current.orig.height}` : ''} · {formatBytes(current.orig.bytes)}</p>
					{#if current.gps}<p class="kv"><b>gps</b> {current.gps.lat}, {current.gps.lon}</p>{/if}
					<p class="kv"><b>status</b> {where(current)}</p>
					{#if current.ar}<p class="kv ids"><b>arweave</b> original <code>{current.ar.original}</code><br />display <code>{current.ar.display}</code></p>{/if}
					{#if promoteOpen && !current.ar}
						<div class="promo">
							<h3>seal to Arweave</h3>
							<p class="pnote">Your browser seals it with your content key; only that ciphertext is stored, permanently, on Arweave. Anyone can fetch the ciphertext, and it opens with your key, which itself opens to everyone on 2095-02-13. <b>This cannot be undone or deleted.</b></p>
							{#if previewing}<p class="kv">checking the cost…</p>{/if}
							{#if preview}
								<p class="kv"><b>uploads</b> original {formatBytes(preview.sizes[0])} + viewing copy {formatBytes(preview.sizes[1])}</p>
								{#if !preview.wallet.configured}
									<p class="ferr">The Arweave wallet is not set up on the server yet, so nothing can be uploaded.</p>
								{:else}
									<p class="kv"><b>cost</b> {dollars(preview.usd) || '—'} · {credits(preview.winc)} credits</p>
									<p class="kv"><b>balance</b> {balanceNote(preview) || 'unknown'}</p>
									{#if preview.enough === false}
										<p class="ferr">Not enough Turbo credits. Top up wallet <code>{preview.wallet.address}</code> at ardrive.io/turbo, then try again.</p>
									{/if}
								{/if}
							{/if}
							{#if promoteError}<p class="ferr">{promoteError}</p>{/if}
							{#if promoting}<p class="kv"><b>working</b> {promoteStep}…</p>{/if}
							<div class="btns">
								<button class="btn warn" onclick={() => doPromote(current)} disabled={!canPromote}>{promoting ? 'working…' : 'seal and upload, permanently'}</button>
								<button class="btn" onclick={() => (promoteOpen = false)} disabled={promoting}>cancel</button>
							</div>
						</div>
					{/if}
					<div class="btns">
						{#if editable}<button class="btn" onclick={() => startEdit(current)}>edit details</button>{/if}
						{#if coll.kind === 'image' && !video && editable && !current.ar && !promoteOpen}<button class="btn" onclick={() => openPromote(current)}>promote to arweave</button>{/if}
						<button class="btn" onclick={() => downloadOriginal(current)} disabled={downloading}>{downloading ? 'fetching original…' : 'download original'}</button>
						{#if editable}
							{#if confirming}
								<button class="btn warn" onclick={() => trash(current)}>yes, move to trash</button>
								<button class="btn" onclick={() => (confirming = false)}>no</button>
							{:else}
								<button class="btn" onclick={() => (confirming = true)}>trash</button>
							{/if}
						{/if}
					</div>
				{/if}
			</aside>
		</div>
	</div>
{/if}

<style>
	.dates { display: grid; grid-template-columns: auto 1fr; gap: 0.1rem 0.7rem; margin: 0 0 0.8rem; font-size: 0.85em; opacity: 0.7; }
	.dates dd { margin: 0; }
	.lb { position: fixed; inset: 0; z-index: 500; background: rgba(8, 8, 10, 0.985); color: #eee; display: flex; flex-direction: column; font-family: var(--font-ui); }
	.lb-top { display: flex; align-items: center; gap: 0.5rem; padding: 0.5rem 0.75rem; }
	.lb-sp { flex: 1; }
	.lb-pos { font-size: 0.7rem; letter-spacing: 0.1em; opacity: 0.7; }
	.lb-btn { background: none; border: 1px solid rgba(255, 255, 255, 0.25); color: #eee; width: 2.75rem; height: 2.75rem; font-size: 1.2rem; border-radius: 3px; cursor: pointer; }
	.lb-btn:disabled { opacity: 0.3; cursor: default; }
	.lb-body { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; overscroll-behavior: contain; }
	.lb-img { flex: 0 0 auto; min-height: 45vh; display: grid; place-items: center; padding: 0 0.5rem; position: relative; }
	.lb-img img, .lb-img video { max-width: 100%; max-height: 70vh; object-fit: contain; }
	.lb-img img.blur { filter: blur(2px); opacity: 0.85; }
	.lb-note { position: absolute; bottom: 0.3rem; font-size: 0.64rem; letter-spacing: 0.08em; opacity: 0.7; margin: 0; }
	.lb-note.err { color: #f0a0a0; opacity: 1; max-width: 90%; text-align: center; }
	/* the details are one tidy card; with no picture (sound) it sits centred instead of in the corner */
	.lb-info { padding: 1.1rem 1.25rem 1.4rem; max-width: 46rem; width: calc(100% - 1.5rem); margin: 0.5rem auto 2rem; box-sizing: border-box; background: rgba(255, 255, 255, 0.045); border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 6px; }
	.solo { justify-content: center; align-items: center; }
	.solo .lb-info { max-width: 32rem; margin: auto; }
	.solo h2 { font-size: 1.3rem; }
	h2 { color: #fff; font-size: 1.1rem; margin: 0 0 0.2rem; font-weight: 500; }
	.when { margin: 0 0 0.8rem; font-size: 0.85rem; }
	.src { opacity: 0.55; font-size: 0.7rem; letter-spacing: 0.04em; margin-left: 0.4rem; }
	.caption { font-style: italic; opacity: 0.85; }
	.note { white-space: pre-wrap; line-height: 1.55; font-size: 0.85rem; }
	.kv { font-size: 0.78rem; letter-spacing: 0.02em; margin: 0; padding: 0.4rem 0; border-top: 1px solid rgba(255, 255, 255, 0.08); opacity: 0.92; display: grid; grid-template-columns: 5.2rem minmax(0, 1fr); gap: 0.6rem; overflow-wrap: anywhere; }
	.kv b { text-transform: uppercase; font-size: 0.58rem; letter-spacing: 0.12em; opacity: 0.55; font-weight: 500; padding-top: 0.15rem; }
	.kv.ids { display: block; }
	.kv a { color: #bcd; }
	.ids { opacity: 0.6; }
	code { font-size: 0.9em; word-break: break-all; }
	.chips { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0.6rem 0; }
	.hints { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: -0.2rem 0 0.6rem; }
	.hints .n { opacity: 0.5; margin-left: 0.2rem; }
	.chip { border: 1px solid rgba(255, 255, 255, 0.3); background: none; color: #eee; border-radius: 2px; cursor: pointer; padding: 0.4rem 0.65rem; min-height: 2.2rem; font-family: var(--font-ui); font-size: 0.66rem; letter-spacing: 0.06em; }
	.promo { margin-top: 1.2rem; padding: 0.9rem; border: 1px solid rgba(255, 255, 255, 0.25); border-radius: 3px; background: rgba(255, 255, 255, 0.04); }
	.promo h3 { margin: 0 0 0.4rem; font-size: 0.8rem; letter-spacing: 0.1em; text-transform: uppercase; font-weight: 500; color: #fff; }
	.pnote { font-size: 0.74rem; line-height: 1.5; opacity: 0.8; margin: 0 0 0.6rem; }
	.btns { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1rem; }
	.btn { background: none; border: 1px solid rgba(255, 255, 255, 0.3); color: #eee; border-radius: 3px; cursor: pointer; padding: 0.55rem 0.8rem; min-height: 2.5rem; font-family: var(--font-ui); font-size: 0.66rem; letter-spacing: 0.1em; text-transform: uppercase; }
	.btn:disabled { opacity: 0.5; cursor: default; }
	.btn.warn { border-color: #e88; color: #f5b5b5; }
	label { display: block; font-size: 0.6rem; letter-spacing: 0.12em; text-transform: uppercase; opacity: 0.9; margin: 0.7rem 0 0; }
	label.check { display: flex; align-items: center; gap: 0.5rem; text-transform: none; font-size: 0.8rem; letter-spacing: 0.03em; min-height: 2.5rem; }
	.hint { text-transform: none; letter-spacing: 0.02em; opacity: 0.5; margin-left: 0.3rem; }
	input:not([type='checkbox']), textarea { display: block; width: 100%; box-sizing: border-box; margin-top: 0.25rem; background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(255, 255, 255, 0.25); color: #fff; border-radius: 3px; padding: 0.55rem 0.6rem; font-family: var(--font-ui); font-size: 0.85rem; }
	textarea { resize: vertical; }
	.ferr { color: #f5a5a5; font-size: 0.75rem; margin: 0.6rem 0 0; }

	@media (min-width: 900px) {
		.lb-body { flex-direction: row; overflow: hidden; }
		.lb-img { flex: 1 1 62%; min-height: 0; }
		.lb-img img, .lb-img video { max-height: calc(100vh - 5rem); }
		.lb-info { flex: 0 0 min(30rem, 38%); align-self: stretch; min-height: 0; overflow-y: auto; overscroll-behavior: contain; margin: 0.5rem 0.75rem 0.75rem 0; width: auto; }
		.solo .lb-info { flex: 0 1 32rem; align-self: center; max-height: calc(100vh - 6rem); margin: auto; }
	}
</style>
