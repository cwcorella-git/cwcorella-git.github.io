<script lang="ts">
	import { renderLibrary, shouldUseMath } from '$lib/markdown/library';
	import '$lib/markdown/lib-prose.css';
	import TierBadge from './TierBadge.svelte';
	import 'katex/dist/katex.min.css';
	import { libraryState, libraryClient } from '$lib/library/libraryState.svelte';
	import type { Decision } from '$lib/library/types';
	import type { EditDraft } from '$lib/library/editLogic';
	import { toast } from '$lib/admin/toast.svelte';
	import DocInfoPanel from './DocInfoPanel.svelte';
	import DocEditor from './DocEditor.svelte';
	import { resolveKey, isTextTarget } from '$lib/library/keyLogic';
	import { resolveFigures } from '$lib/library/figures';
	import { ApiError, AuthError, OfflineError } from '$lib/library/api';

	const DECISIONS: Decision[] = ['keep', 'hide', 'delete'];
	function decide(d: Decision) { libraryState.setDecision(d); }

	function close() {
		libraryState.closeDoc();
	}

	function handleKeydown(e: KeyboardEvent) {
		// All gating — overlay open, document settled, auto-repeat — lives in
		// resolveKey, which is pure and unit-tested. A null means "not ours".
		const action = resolveKey(e, {
			hasDoc: libraryState.openDoc !== null,
			status: libraryState.openDocStatus,
			editMode: libraryState.editMode,
			isTextTarget: isTextTarget(e.target)
		});
		if (!action) return;

		if (action.kind === 'close') {
			if (libraryState.editMode) {
				libraryState.cancelEdit();
			} else {
				close();
			}
			return;
		}

		e.preventDefault();

		if (action.kind === 'nav') {
			if (action.dir === 'prev') void libraryState.openPrevDoc();
			else void libraryState.openNextDoc();
			return;
		}

		if (action.kind === 'mark') {
			// Deliberately no advance: marking happens while reading, often alongside
			// a decision, so advancing here would fight the user.
			if (action.flag === 'visibility') void libraryState.toggleVisibility();
			else void libraryState.toggleNeedsFormatting();
			return;
		}

		// Decide and advance. Deliberately NOT awaited: the write is optimistic, so
		// advancing immediately is what makes one-keystroke triage feel instant.
		void libraryState.setDecision(action.decision);
		void libraryState.openNextDoc();
	}

	function startEditing() {
		libraryState.startEdit();
		void libraryState.loadVersions();
	}

	async function handleSave(draft: EditDraft) {
		try {
			await libraryState.saveEdit(draft);
			toast.success('saved');
			void libraryState.loadVersions();
		} catch {
			toast.error('save failed — your text is kept');
		}
	}

	async function handleRestore(id: number) {
		try {
			await libraryState.revert({ version_id: id });
			toast.success('restored');
			void libraryState.loadVersions();
		} catch {
			toast.error('restore failed');
		}
	}

	async function handleRestoreOriginal() {
		try {
			await libraryState.revert({ original: true });
			toast.success('restored original');
			void libraryState.loadVersions();
		} catch {
			toast.error('restore failed');
		}
	}

	async function handleDownload(doc: { id: number; slug: string }) {
		try {
			const md = await libraryClient.downloadMarkdown(doc.id);
			const blob = new Blob([md], { type: 'text/markdown' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = doc.slug + '.md';
			a.click();
			URL.revokeObjectURL(url);
		} catch {
			toast.error('download failed');
		}
	}

	function handleBackdropClick() {
		close();
	}

	// Lock both document scrolling elements while the reader is open. Depending on
	// browser/root overflow propagation, hiding body alone can leave the viewport's
	// (html) scrollbar active behind .doc-scroll, making the two scrollbars overlap.
	$effect(() => {
		const open = libraryState.openDoc !== null || libraryState.openDocStatus === 'loading';
		if (!open) return;
		const root = document.documentElement;
		const prevRoot = root.style.overflow;
		const prevBody = document.body.style.overflow;
		root.style.overflow = 'hidden';
		document.body.style.overflow = 'hidden';
		return () => {
			root.style.overflow = prevRoot;
			document.body.style.overflow = prevBody;
		};
	});

	// VG's pipeline (rulings R2). HTML and TOC come from ONE parse, so the TOC's
	// anchors are the ids VG assigns (repeats numbered: notes, notes-2).
	const rendered = $derived(
		libraryState.openDoc?.body
			? renderLibrary(libraryState.openDoc.body, { math: shouldUseMath(libraryState.openDoc.source) })
			: { html: '', toc: [] }
	);
	const bodyHtml = $derived(rendered.html);
	const toc = $derived(rendered.toc);

	let activeAnchor = $state<string | null>(null);
	let bodyEl: HTMLElement | undefined = $state();
	let scrollEl: HTMLElement | undefined = $state();

	// Figures. A body references them by name and the API serves them behind a
	// Bearer token on another origin, so an <img src> -- of either shape either
	// ingest has ever written -- gets a 404 or a 401 and never the picture. They
	// are fetched by the authenticated client and handed over as blob URLs; see
	// $lib/library/figures.ts for why no string rewrite can do this.
	//
	// Keyed on bodyHtml so it re-runs when a new document opens, and the
	// teardown revokes every URL it made: this reader swaps documents without a
	// page load, so a leaked blob URL per figure would accumulate for the life
	// of the tab.
	$effect(() => {
		void bodyHtml;
		const body = bodyEl;
		const doc = libraryState.openDoc;
		if (!body || !doc) return;
		return resolveFigures(
			body,
			{ source: doc.source, slug: doc.slug },
			{
				fetchAsset: (ref) => libraryClient.fetchAsset(ref.source, ref.slug, ref.name),
				// Reported once per document rather than per figure: a book with
				// forty broken figures should not be forty toasts. Silence is what
				// let this bug live for three sessions, so it is not an option.
				//
				// The error itself goes to the console EVERY time, unthrottled.
				// Until 2026-12-17 this callback took the error and dropped it, so
				// the only evidence a reader could give was the alt text -- which
				// says a figure failed and nothing about why. AuthError (401),
				// ApiError(404/413) and OfflineError (fetch rejected, e.g. CORS)
				// have completely different causes and identical symptoms, and
				// four sessions were spent not knowing which one this was.
				onError: (ref, error) => {
					console.error('[library] figure fetch failed', ref, error);
					if (!figureErrorShown) {
						figureErrorShown = true;
						const why =
							error instanceof ApiError
								? `HTTP ${error.status}`
								: error instanceof AuthError
									? 'not authorised'
									: error instanceof OfflineError
										? 'request blocked or offline'
										: 'unknown error';
						toast.error(`a figure could not be loaded (${ref.name}) — ${why}`);
					}
				}
			}
		);
	});

	let figureErrorShown = false;
	$effect(() => {
		void bodyHtml;
		figureErrorShown = false;
	});

	// Active-section highlight: observe rendered heading anchors within the
	// scroll container; pick the topmost intersecting one. Rebuilds when the
	// body HTML or TOC changes (i.e. a new document opens).
	$effect(() => {
		void bodyHtml; // rebuild when body changes
		const body = bodyEl;
		const root = scrollEl;
		activeAnchor = null;
		if (!body || !root || toc.length === 0) return;

		const anchors: HTMLElement[] = [];
		for (const entry of toc) {
			const el = body.querySelector<HTMLElement>(`#${CSS.escape(entry.anchor)}`);
			if (el) anchors.push(el);
		}
		if (anchors.length === 0) return;

		const visible = new Map<string, boolean>();
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					const id = (entry.target as HTMLElement).id;
					if (!id) continue;
					if (entry.isIntersecting) visible.set(id, true);
					else visible.delete(id);
				}
				if (visible.size === 0) return;
				let bestId: string | null = null;
				let bestTop = Number.POSITIVE_INFINITY;
				for (const id of visible.keys()) {
					const el = anchors.find((a) => a.id === id);
					if (!el) continue;
					const top = el.getBoundingClientRect().top;
					if (top < bestTop) { bestTop = top; bestId = id; }
				}
				if (bestId) activeAnchor = bestId;
			},
			{ root, rootMargin: '0px 0px -65% 0px', threshold: [0, 1] }
		);
		anchors.forEach((a) => observer.observe(a));
		return () => observer.disconnect();
	});

	function handleJump(anchor: string) {
		const body = bodyEl;
		const root = scrollEl;
		if (!body || !root) return;
		const el = body.querySelector<HTMLElement>(`#${CSS.escape(anchor)}`);
		if (!el) return;
		const top = root.scrollTop + (el.getBoundingClientRect().top - root.getBoundingClientRect().top) - 16;
		root.scrollTo({ top, behavior: 'smooth' });
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if libraryState.openDoc !== null || libraryState.openDocStatus === 'loading'}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div class="backdrop" role="presentation" onclick={handleBackdropClick}></div>
	<div class="overlay" role="dialog" aria-modal="true" aria-label={libraryState.openDoc?.title ?? 'Document'}>
		<div class="overlay-header">
			<div class="nav-group">
				<button class="nav-btn" onclick={() => libraryState.openPrevDoc()} disabled={!libraryState.hasPrev} aria-label="Previous document">‹</button>
				<button class="nav-btn" onclick={() => libraryState.openNextDoc()} disabled={!libraryState.hasNext} aria-label="Next document">›</button>
			</div>
			<span class="doc-title">{libraryState.openDoc?.title ?? ''}</span>
			<div class="decide-group" role="group" aria-label="Curation decision">
				{#each DECISIONS as d (d)}
					<button
						class="decide-btn decide-{d}"
						class:active={libraryState.openDoc?.decision === d}
						aria-pressed={libraryState.openDoc?.decision === d}
						onclick={() => decide(d)}
					>{d}</button>
				{/each}
			</div>
			<div class="mark-group" role="group" aria-label="Document marks">
				<button
					class="mark-btn"
					class:active={libraryState.openDoc?.visibility === 'public'}
					aria-pressed={libraryState.openDoc?.visibility === 'public'}
					onclick={() => libraryState.toggleVisibility()}
				>{libraryState.openDoc?.visibility === 'public' ? 'public' : 'private'}</button>
				<button
					class="mark-btn"
					class:active={!!libraryState.openDoc?.needs_formatting}
					aria-pressed={!!libraryState.openDoc?.needs_formatting}
					onclick={() => libraryState.toggleNeedsFormatting()}
				>{libraryState.openDoc?.needs_formatting ? 'needs fmt' : 'clean'}</button>
			</div>
			{#if libraryState.openDoc}
				<button class="dl-btn" onclick={() => handleDownload(libraryState.openDoc!)}>↓ .md</button>
			{/if}
			{#if libraryState.openDoc && !libraryState.editMode}
				<button class="edit-btn" onclick={startEditing}>edit</button>
			{/if}
			<button class="close-btn" onclick={close} aria-label="Close">×</button>
		</div>

		<div class="overlay-body">
			{#if libraryState.openDocStatus === 'loading'}
				<div class="state-center">
					<span class="spinner" aria-label="Loading"></span>
					<p class="state-msg">loading…</p>
				</div>
			{:else if libraryState.openDocStatus === 'error'}
				<div class="state-center">
					<p class="state-msg error">couldn't load this document.</p>
				</div>
			{:else if libraryState.openDoc}
				{@const doc = libraryState.openDoc}
				<div class="doc-scroll" bind:this={scrollEl}>
					<div class="reader-grid">
						<DocInfoPanel
							{toc}
							{activeAnchor}
							{doc}
							onJump={handleJump}
							versions={libraryState.versions}
							onRestore={handleRestore}
							onRestoreOriginal={handleRestoreOriginal}
						/>
						<div class="prose-col">
							{#if libraryState.editMode}
								<DocEditor {doc} onCancel={() => libraryState.cancelEdit()} onSave={handleSave} />
							{:else}
								<h2 class="doc-heading">{doc.title} <TierBadge tier={doc.tier} /></h2>
								<div class="doc-body lib-prose" bind:this={bodyEl}>
									{#if doc.body && doc.body.trim().length > 0}
										<!-- eslint-disable-next-line svelte/no-at-html-tags -->
										{@html bodyHtml}
									{:else}
										<p class="empty-note">(no body)</p>
									{/if}
								</div>
							{/if}
						</div>
					</div>
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 299;
		background: var(--backdrop-overlay);
	}

	.overlay {
		position: fixed;
		inset: 0;
		z-index: 300;
		background: var(--glass-bg-heavy);
		backdrop-filter: var(--glass-blur-heavy);
		-webkit-backdrop-filter: var(--glass-blur-heavy);
		display: flex;
		flex-direction: column;
	}

	.overlay-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.9rem;
		padding: 1rem 2rem;
		border-bottom: 1px solid rgba(var(--ui-rgb), 0.20);
		flex-shrink: 0;
	}

	.doc-title {
		font-family: var(--font-prose);
		font-size: 0.95rem;
		color: var(--clr-text);
		flex: 1;
		min-width: 0;
		text-align: center;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		padding: 0 1rem;
	}

	.nav-group, .decide-group, .mark-group { display: flex; gap: 0.3rem; }
	.nav-btn, .decide-btn, .mark-btn, .edit-btn, .dl-btn {
		background: none;
		border: 1px solid rgba(var(--ui-rgb), 0.28);
		color: var(--clr-text);
		font-family: var(--font-ui);
		font-size: 0.62rem; letter-spacing: 0.06em; text-transform: uppercase;
		padding: 0.2rem 0.5rem; cursor: pointer; transition: all 0.15s;
	}
	.nav-btn:disabled { opacity: 0.3; cursor: default; }
	.decide-btn:hover, .mark-btn:hover, .edit-btn:hover, .dl-btn:hover { border-color: rgba(var(--ui-rgb), 0.45); }
	.decide-btn.active, .mark-btn.active { border-color: var(--clr-text); opacity: 1; }
	.decide-delete.active { color: var(--clr-danger); border-color: var(--clr-danger); }

	.close-btn {
		background: none;
		border: none;
		color: var(--clr-text);
		font-size: 1.4rem;
		cursor: pointer;
		padding: 0;
		line-height: 1;
		transition: color 0.15s;
	}
	.close-btn:hover { color: var(--clr-text); }

	.overlay-body {
		flex: 1;
		display: flex;
		overflow: hidden;
	}

	.state-center {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		align-items: center;
		justify-content: center;
	}

	.state-msg {
		font-family: var(--font-ui);
		font-size: 0.75rem;
		letter-spacing: 0.08em;
		color: var(--clr-text);
	}
	.state-msg.error { color: var(--clr-danger); }

	.spinner {
		display: inline-block;
		width: 20px;
		height: 20px;
		border: 2px solid rgba(var(--ui-rgb), 0.15);
		border-top-color: var(--clr-text);
		border-radius: 50%;
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin { to { transform: rotate(360deg); } }

	.doc-scroll {
		flex: 1;
		overflow-y: auto;
		width: 100%;
	}

	.reader-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		max-width: 760px;
		margin: 0 auto;
		padding: 0 1.25rem 2rem;
	}
	@media (min-width: 900px) {
		.reader-grid {
			grid-template-columns: minmax(0, 720px) 240px;
			gap: 2rem;
			max-width: 1040px;
			padding: 2rem 1.5rem;
		}
		.reader-grid :global(.sidebar) {
			position: sticky;
			top: 2rem;
			align-self: start;
			max-height: calc(100vh - 4rem);
			overflow-y: auto;
			grid-column: 2;
			grid-row: 1;
		}
		.prose-col {
			grid-column: 1;
			grid-row: 1;
		}
	}
	.prose-col { min-width: 0; padding-top: 2rem; }
	@media (min-width: 900px) { .prose-col { padding-top: 0; } }

	.doc-heading {
		font-family: var(--font-prose);
		font-weight: normal;
		font-size: 1.4rem;
		color: var(--clr-text);
		margin: 0 0 1rem;
	}

	.doc-body {
		margin-top: 1.5rem;
		border-top: 1px solid rgba(var(--ui-rgb), 0.15);
		padding-top: 1.5rem;
	}

	.empty-note {
		font-family: var(--font-ui);
		font-size: 0.7rem;
		letter-spacing: 0.05em;
		color: var(--clr-text);
		opacity: 0.5;
	}

	/* Body typography lives in $lib/markdown/lib-prose.css (VG's renderer styles). */
</style>
