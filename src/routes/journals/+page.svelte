<script lang="ts">
	import { adminState, writeQueue, journalCache, journalIndexState } from '$lib/admin/state.svelte';
	import { archiveState } from '$lib/admin/archive.svelte';
	import { sealContent, sealContentKey } from '$lib/admin/tlock';
	import { renderMarkdown } from '$lib/admin/markdown';
	import { toast } from '$lib/admin/toast.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { generateJournalSlug } from '$lib/admin/slug';
	import type { JournalMeta } from '$lib/types';
	import { env } from '$env/dynamic/public';
	import { findSuperseded, rememberSuperseded, sharedGet, sharedSend, type SharedDoc, type SharedList, type SharedMeta } from '$lib/journals/shared';
	import { ensureKeys, openSnapshot, recordDecision, type Snapshot } from '$lib/journals/snapshot';
	import type { HeldEntry } from '$lib/journals/capsule';
	import { decryptDoc, decryptDocWithKey, importRawKey, type EncryptedDoc } from '$lib/admin/crypto';

	// ── sealed manifest (public, no key required) ─────────────────────────
	type SealedManifestEntry = { slug: string; title: string };
	let sealedManifest = $state<SealedManifestEntry[]>([]);

	$effect(() => {
		if (!adminState.active && !archiveState.mode) {
			fetch('/docs/private/sealed-manifest.json')
				.then(r => r.ok ? r.json() : [])
				.then((data: SealedManifestEntry[]) => { sealedManifest = data; })
				.catch(() => {});
		}
	});

	// ── index ─────────────────────────────────────────────────────────────
	let indexError = $state('');

	$effect(() => {
		if (adminState.active && !journalIndexState.loaded) loadIndex();
	});

	async function loadIndex() {
		indexError = '';
		try {
			const res = await fetch('/docs/private/journals-index.enc');
			if (!res.ok) throw new Error(res.status === 404
				? 'Index not found — run scripts/encrypt-journals.mjs first.'
				: `HTTP ${res.status}`);
			const enc = await res.json();
			const json = await adminState.decryptContent(enc);
			journalIndexState.set(JSON.parse(json));
		} catch (e: unknown) {
			indexError = e instanceof Error && e.name === 'OperationError'
				? 'Incorrect content key.'
				: (e instanceof Error ? e.message : 'Failed to load index.');
		}
	}

	async function saveIndex(newIndex: JournalMeta[], message: string, extraUpdates: { path: string; content: string }[] = [], deletions: string[] = []) {
		const encIndex = await adminState.encryptContent(JSON.stringify(newIndex));
		writeQueue.push({
			domain: 'journals-index',
			encIndexJson: JSON.stringify(encIndex),
			extraUpdates,
			deletions,
			message
		});
		journalIndexState.set(newIndex);
	}

	// ── shared with Veritable Games (read-only) ───────────────────────────
	const apiBase = env.PUBLIC_LIBRARY_API_URL || 'https://library-api.cwcorella.com';
	let shared = $state<SharedList | null>(null);
	let sharedNote = $state('');
	let superseded = $state<Set<string>>(new Set());
	let which = $state<'all' | 'shared' | 'local'>('all');
	let category = $state('');
	let sharedStarted = false;

	$effect(() => {
		if (adminState.active && journalIndexState.loaded && adminState.libraryToken && !sharedStarted) {
			sharedStarted = true;
			loadShared();
		}
	});

	// The encrypted copy in this repo: the fallback when the workstation is down.
	let snapshot: Snapshot | null = null;
	let offline = $state(false);
	let held = $state<HeldEntry[]>([]);
	const canWrite = $derived(shared !== null && !offline && adminState.active);
	const pending = $derived(held.filter((h) => !h.decision));
	// Notes the scanner flagged, held or already included: tagged and listed first.
	let included = $state<{ id: number; reasons?: string[] }[]>([]);
	const flagged = $derived(new Map<number, string[]>([
		...included.flatMap((i) => (i.reasons ? [[i.id, i.reasons] as [number, string[]]] : [])),
		...held.map((h) => [h.id, h.reasons] as [number, string[]])
	]));
	const heldById = $derived(new Map(pending.map((h) => [h.id, h])));
	const writable = $derived((shared?.categories ?? []).filter((c) => c.writable));

	const api = {
		get: <T,>(path: string) => sharedGet<T>(path, adminState.libraryToken, apiBase),
		send: <T,>(method: 'POST' | 'PUT', path: string, body: unknown) =>
			sharedSend<T>(method, path, body, adminState.libraryToken, apiBase)
	};

	function fromSnapshot(snap: Snapshot) {
		shared = {
			categories: snap.index.categories,
			items: [...snap.index.items].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
		};
	}

	async function loadShared() {
		sharedNote = 'loading shared journals…';
		superseded = rememberSuperseded(new Set(), localStorage);
		try {
			shared = await api.get<SharedList>('/journals');
			sharedNote = '';
		} catch (e: unknown) {
			await loadOffline(e instanceof Error ? e.message : 'unknown error');
			return;
		}
		offline = false;
		prepareSnapshot();
		try {
			const vg = new Set((await api.get<{ fingerprints: string[] }>('/journals/fingerprints')).fingerprints);
			const slugs = journalIndexState.entries.filter((e) => !e.sealed && !superseded.has(e.slug)).map((e) => e.slug);
			const found = await findSuperseded(slugs, vg, async (slug) => {
				const res = await fetch(`/docs/private/journals/${slug}.enc`);
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				return journalCache.get(slug) ?? adminState.decryptContent(await res.json());
			}, localStorage, (done, total) => {
				sharedNote = done < total ? `comparing your older journals… ${done} of ${total}` : '';
			});
			superseded = rememberSuperseded(found, localStorage);
		} catch (e: unknown) {
			sharedNote = `older copies not checked: ${e instanceof Error ? e.message : 'unknown error'}`;
		}
	}

	async function loadOffline(reason: string) {
		offline = true;
		try {
			snapshot = await openSnapshot((d) => adminState.decryptContent(d));
		} catch {
			snapshot = null;
		}
		if (snapshot) {
			fromSnapshot(snapshot);
			held = snapshot.index.held;
			included = snapshot.index.items;
			sharedNote = `${reason}. Showing the copy from ${snapshot.index.generated.slice(0, 10)}, read-only.`;
		} else {
			sharedNote = `shared journals unavailable: ${reason}`;
		}
	}

	/** Make the snapshot's keys if needed, and list anything it is holding back. */
	async function prepareSnapshot() {
		if (!adminState.pat) return;
		try {
			const made = await ensureKeys(
				adminState.pat,
				(t) => adminState.encryptContent(t),
				(d) => adminState.decryptContent(d)
			);
			if (made) { toast.success('Snapshot keys made. The first copy is written within a day.'); return; }
			snapshot = await openSnapshot((d) => adminState.decryptContent(d));
			held = snapshot?.index.held ?? [];
			included = snapshot?.index.items ?? [];
		} catch {
			toast.error('Could not check the snapshot.');
		}
	}

	async function decide(entry: HeldEntry, decision: 'include' | 'exclude') {
		try {
			await recordDecision(adminState.pat, entry.ref, decision);
			held = held.map((h) => (h.ref === entry.ref ? { ...h, decision } : h));
		} catch {
			toast.error('Could not save that choice.');
		}
	}

	// ── archive (2095): the snapshot opens with the recovered content key ──
	$effect(() => {
		if (!archiveState.mode || adminState.active || sharedStarted) return;
		sharedStarted = true;
		const decrypt = async (d: EncryptedDoc) => {
			if (d.salt) return decryptDoc(d, archiveState.contentKey);
			const key = await importRawKey(archiveState.contentKey);
			if (!key) throw new Error('bad key');
			return decryptDocWithKey(d, key);
		};
		openSnapshot(decrypt).then((snap) => {
			if (!snap) return;
			snapshot = snap;
			offline = true;
			fromSnapshot(snap);
		}).catch(() => { sharedNote = 'the shared journals would not open.'; });
	});

	const categoryName = $derived(new Map((shared?.categories ?? []).map((c) => [c.id, c.name])));

	let sharedEntry = $state<SharedMeta | null>(null);

	async function sharedDoc(entry: SharedMeta): Promise<SharedDoc> {
		if (!offline) return api.get<SharedDoc>(`/journals/${entry.id}`);
		const file = snapshot?.index.items.find((i) => i.id === entry.id)?.file;
		if (!file) throw new Error('not in the snapshot');
		return { ...entry, content: (await snapshot!.read(file)).content };
	}

	async function openShared(entry: SharedMeta) {
		sharedEntry = entry;
		readerHtml = '';
		readerLoading = true;
		try {
			const doc = await sharedDoc(entry);
			if (sharedEntry?.id === entry.id) readerHtml = renderMarkdown(doc.content ?? '');
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : 'Failed to load.');
			sharedEntry = null;
		} finally {
			readerLoading = false;
		}
	}

	const meta = (d: SharedDoc): SharedMeta => ({
		id: d.id, title: d.title, category_id: d.category_id,
		created_at: d.created_at, updated_at: d.updated_at, content_hash: d.content_hash
	});
	function putShared(d: SharedDoc) {
		if (shared) shared = { ...shared, items: [meta(d), ...shared.items.filter((i) => i.id !== d.id)] };
	}
	function dropShared(id: number) {
		if (shared) shared = { ...shared, items: shared.items.filter((i) => i.id !== id) };
	}

	let editorWhere = $state<'vg' | 'local'>('local');
	let editorVg = $state<SharedDoc | null>(null);
	let editorCategory = $state('uncategorized');

	async function startEditShared(entry: SharedMeta) {
		editorMode = 'edit';
		editorEntry = null;
		editorWhere = 'vg';
		editorVg = null;
		editorTitle = entry.title;
		editorContent = '';
		editorCategory = entry.category_id ?? 'uncategorized';
		editorLoading = true;
		try {
			editorVg = await sharedDoc(entry);
			editorContent = editorVg.content ?? '';
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : 'Failed to load content.');
			editorMode = 'none';
		} finally {
			editorLoading = false;
		}
	}

	async function saveShared(title: string) {
		let doc: SharedDoc;
		if (editorMode === 'create') {
			doc = await api.send<SharedDoc>('POST', '/journals', { title, content: editorContent, category_id: editorCategory });
		} else {
			const was = editorVg!;
			const patch: Record<string, string> = {};
			if (title !== was.title) patch.title = title;
			if (editorContent !== (was.content ?? '')) {
				patch.content = editorContent;
				patch.base_hash = was.content_hash!;
			}
			if (editorCategory !== (was.category_id ?? 'uncategorized')) patch.category_id = editorCategory;
			if (!Object.keys(patch).length) return;
			doc = await api.send<SharedDoc>('PUT', `/journals/${was.id}`, patch);
		}
		putShared(doc);
	}

	// One pending destructive step at a time, confirmed in the row.
	let confirmingVg = $state<{ id: number; action: 'trash' | 'keep' } | null>(null);
	let confirmingMove = $state<string | null>(null);
	let moving = $state(false);

	async function trashShared(entry: SharedMeta) {
		await api.send('POST', `/journals/${entry.id}/trash`, { base_hash: entry.content_hash });
		dropShared(entry.id);
	}

	/** VG → this repo only. Written here first: if trashing then fails, both exist. */
	async function keepHereOnly(entry: SharedMeta) {
		const doc = await sharedDoc(entry);
		const content = doc.content ?? '';
		const slug = await generateJournalSlug(content, journalIndexState.entries.map(e => e.slug));
		journalCache.set(slug, content);
		const enc = await adminState.encryptContent(content);
		await saveIndex(
			[{ slug, title: doc.title, date: doc.created_at.slice(0, 10) }, ...journalIndexState.entries],
			'move journal from VG',
			[{ path: `static/docs/private/journals/${slug}.enc`, content: JSON.stringify(enc) }]
		);
		await trashShared(meta(doc));
		toast.success('Moved here. VG has it in its trash.');
	}

	async function confirmVg(entry: SharedMeta) {
		moving = true;
		try {
			if (confirmingVg?.action === 'keep') await keepHereOnly(entry);
			else await trashShared(entry);
			confirmingVg = null;
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : 'Failed.');
		} finally {
			moving = false;
		}
	}

	/** This repo → VG. Created there first, removed here only once that worked. */
	async function moveToVg(entry: JournalMeta) {
		moving = true;
		try {
			let content = journalCache.get(entry.slug);
			if (content === undefined) {
				const res = await fetch(`/docs/private/journals/${entry.slug}.enc`);
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				content = await adminState.decryptContent(await res.json());
			}
			putShared(await api.send<SharedDoc>('POST', '/journals', { title: entry.title, content }));
			await deleteEntry(entry);
			confirmingMove = null;
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : 'Move failed.');
		} finally {
			moving = false;
		}
	}

	// ── reader ────────────────────────────────────────────────────────────
	let readerEntry = $state<JournalMeta | null>(null);
	let readerHtml = $state('');
	let readerLoading = $state(false);

	async function openReader(entry: JournalMeta) {
		readerEntry = entry;
		readerHtml = '';
		readerLoading = true;
		try {
			if (entry.sealed) {
				if (archiveState.mode) {
					const markdown = await archiveState.decryptSealedEntry(entry.slug);
					readerHtml = renderMarkdown(markdown);
				} else {
					readerHtml = '';  // sealed message shown in template
				}
				return;
			}
			// Regular .enc entry
			if (archiveState.mode) {
				const markdown = await archiveState.decryptEntry(entry.slug);
				readerHtml = renderMarkdown(markdown);
				return;
			}
			const cached = journalCache.get(entry.slug);
			if (cached) {
				readerHtml = renderMarkdown(cached);
				return;
			}
			const res = await fetch(`/docs/private/journals/${entry.slug}.enc`);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const markdown = await adminState.decryptContent(await res.json());
			readerHtml = renderMarkdown(markdown);
		} catch (e: unknown) {
			toast.error(e instanceof Error && e.name === 'OperationError'
				? 'incorrect content key'
				: (e instanceof Error ? e.message : 'Failed to load.'));
			readerEntry = null;
		} finally {
			readerLoading = false;
		}
	}

	function closeReader() { readerEntry = null; sharedEntry = null; readerHtml = ''; }

	// ── editor (create / edit) ────────────────────────────────────────────
	let editorMode = $state<'none' | 'create' | 'edit'>('none');
	let editorEntry = $state<JournalMeta | null>(null);
	let editorTitle = $state('');
	let editorDate = $state('');
	let editorContent = $state('');
	let editorLoading = $state(false);
	let editorSaving = $state(false);

	function startCreate() {
		editorMode = 'create';
		editorEntry = null;
		editorWhere = canWrite ? 'vg' : 'local';
		editorVg = null;
		editorCategory = 'uncategorized';
		editorTitle = '';
		editorDate = new Date().toISOString().slice(0, 10);
		editorContent = '';
	}

	async function startEdit(entry: JournalMeta) {
		editorMode = 'edit';
		editorWhere = 'local';
		editorEntry = entry;
		editorTitle = entry.title;
		editorDate = entry.date ?? '';
		editorContent = '';
		editorLoading = true;
		try {
			const cached = journalCache.get(entry.slug);
			if (cached) {
				editorContent = cached;
				return;
			}
			const res = await fetch(`/docs/private/journals/${entry.slug}.enc`);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			editorContent = await adminState.decryptContent(await res.json());
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : 'Failed to load content.');
			editorMode = 'none';
		} finally {
			editorLoading = false;
		}
	}

	function closeEditor() { editorMode = 'none'; editorEntry = null; sealConfirmOpen = false; }

	async function saveEditor() {
		const title = editorTitle.trim();
		if (!title) { toast.error('Title is required.'); return; }
		editorSaving = true;
		try {
			if (editorWhere === 'vg') {
				await saveShared(title);
				closeEditor();
				return;
			}
			const slug = editorMode === 'create'
				? await generateJournalSlug(editorContent, journalIndexState.entries.map(e => e.slug))
				: editorEntry!.slug;

			journalCache.set(slug, editorContent);
			const encContent = await adminState.encryptContent(editorContent);
			const meta: JournalMeta = { slug, title, date: editorDate.trim() || null };
			const newIndex = editorMode === 'create'
				? [meta, ...journalIndexState.entries]
				: journalIndexState.entries.map(e => e.slug === slug ? meta : e);

			await saveIndex(
				newIndex,
				editorMode === 'create' ? `add journal: ${title}` : `update journal: ${title}`,
				[{ path: `static/docs/private/journals/${slug}.enc`, content: JSON.stringify(encContent) }]
			);
			closeEditor();
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : 'Save failed.');
		} finally {
			editorSaving = false;
		}
	}

	// ── seal ──────────────────────────────────────────────────────────────
	let sealConfirmOpen = $state(false);
	let sealLoading = $state(false);

	async function commitSeal() {
		sealConfirmOpen = false;
		sealLoading = true;
		try {
			const plain = editorContent;

			// 1. tlock-encrypt the content
			const tlockCt = await sealContent(plain);

			// 2. Seal the content key if content-key.tlock doesn't exist yet
			const ckCheck = await fetch('/docs/private/content-key.tlock', { method: 'HEAD' });
			const ckExtra: { path: string; content: string }[] = [];
			if (!ckCheck.ok) {
				const sealedKey = await sealContentKey(adminState.contentKey);
				ckExtra.push({ path: 'static/docs/private/content-key.tlock', content: sealedKey });
			}

			// 3. Update index: sealed = true
			const newMeta: JournalMeta = { ...editorEntry!, sealed: true };
			const newIndex = journalIndexState.entries.map(e => e.slug === editorEntry!.slug ? newMeta : e);

			// 4. Update sealed-manifest.json (public)
			const currentManifest: SealedManifestEntry[] = await fetch('/docs/private/sealed-manifest.json')
				.then(r => r.ok ? r.json() : [])
				.catch(() => []);
			const newManifest = [
				...currentManifest.filter((m: SealedManifestEntry) => m.slug !== editorEntry!.slug),
				{ slug: editorEntry!.slug, title: editorEntry!.title }
			];

			// 5. Push to write queue
			await saveIndex(
				newIndex,
				`seal journal entry: ${editorEntry!.slug}`,
				[
					{ path: `static/docs/private/journals/${editorEntry!.slug}.tlock`, content: tlockCt },
					{ path: 'static/docs/private/sealed-manifest.json', content: JSON.stringify(newManifest) },
					...ckExtra,
				],
				[`static/docs/private/journals/${editorEntry!.slug}.enc`]
			);

			closeEditor();
			toast.success('Entry sealed until February 13, 2095.');
		} catch (e: unknown) {
			toast.error(e instanceof Error ? `Seal failed: ${e.message}` : 'Seal failed.');
		} finally {
			sealLoading = false;
		}
	}

	// ── delete ────────────────────────────────────────────────────────────
	let confirmingSlug = $state<string | null>(null);
	let deleteSaving = $state(false);

	async function deleteEntry(entry: JournalMeta) {
		deleteSaving = true;
		try {
			const deletions = entry.sealed
				? [`static/docs/private/journals/${entry.slug}.tlock`]
				: [`static/docs/private/journals/${entry.slug}.enc`];

			// Also remove from sealed-manifest if sealed
			const extraUpdates: { path: string; content: string }[] = [];
			if (entry.sealed) {
				const manifest: SealedManifestEntry[] = await fetch('/docs/private/sealed-manifest.json')
					.then(r => r.ok ? r.json() : [])
					.catch(() => []);
				const newManifest = manifest.filter((m: SealedManifestEntry) => m.slug !== entry.slug);
				extraUpdates.push({ path: 'static/docs/private/sealed-manifest.json', content: JSON.stringify(newManifest) });
			}

			await saveIndex(
				journalIndexState.entries.filter(e => e.slug !== entry.slug),
				`delete journal: ${entry.title}`,
				extraUpdates,
				deletions
			);
			confirmingSlug = null;
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : 'Delete failed.');
		} finally {
			deleteSaving = false;
		}
	}

	// ── actions ───────────────────────────────────────────────────────────
	function focusOnMount(node: HTMLElement) { node.focus(); }

	// ── keyboard ──────────────────────────────────────────────────────────
	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			if (sealConfirmOpen) { sealConfirmOpen = false; return; }
			if (readerEntry || sharedEntry) closeReader();
			else if (editorMode !== 'none') closeEditor();
			else { confirmingSlug = null; }
		}
	}

	// ── archive mode index ────────────────────────────────────────────────
	const activeIndex = $derived(adminState.active ? journalIndexState.entries : archiveState.index);

	// ── search ────────────────────────────────────────────────────────────
	let searchQuery = $state('');

	function matchesSearch(e: { slug: string; title?: string }) {
		const q = searchQuery.trim().toLowerCase();
		return e.slug.toLowerCase().includes(q) || (e.title?.toLowerCase().includes(q) ?? false);
	}

	let sort = $state<'newest' | 'oldest' | 'name'>('newest');
	// Undated (sealed) entries sort last in the date orders.
	function sorted(list: JournalMeta[]): JournalMeta[] {
		const by = (a: JournalMeta, b: JournalMeta) => (a.date ?? '').localeCompare(b.date ?? '');
		if (sort === 'name') return [...list].sort((a, b) => a.slug.localeCompare(b.slug));
		const dated = list.filter((e) => e.date).sort(sort === 'newest' ? (a, b) => by(b, a) : by);
		return [...dated, ...list.filter((e) => !e.date)];
	}
	// One list: this site's journals (minus those VG already has word for word) and VG's.
	type Row = { key: string; name: string; date: string | null } & ({ local: JournalMeta } | { vg: SharedMeta });
	const rows = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		const local: Row[] = which === 'shared' || category ? [] : journalIndexState.entries
			.filter((e) => !superseded.has(e.slug) && (!q || matchesSearch(e)))
			.map((e) => ({ key: e.slug, name: e.slug, date: e.date, local: e }));
		const vg: Row[] = which === 'local' ? [] : (shared?.items ?? [])
			.filter((e) => (!category || e.category_id === category) && (!q || e.title.toLowerCase().includes(q)))
			.map((e) => ({ key: `vg-${e.id}`, name: e.title, date: e.created_at.slice(0, 10), vg: e }));
		const all = [...local, ...vg];
		const dir = sort === 'newest' ? -1 : 1;
		const ordered = sort === 'name'
			? all.sort((a, b) => a.name.localeCompare(b.name))
			: [...all.filter((r) => r.date).sort((a, b) => dir * a.date!.localeCompare(b.date!)), ...all.filter((r) => !r.date)];
		const isFlagged = (r: Row) => 'vg' in r && flagged.has(r.vg.id);
		return [...ordered.filter(isFlagged), ...ordered.filter((r) => !isFlagged(r))];
	});
	const rowTotal = $derived(journalIndexState.entries.length - superseded.size + (shared?.items.length ?? 0));
	let filteredArchive = $derived(
		sorted(searchQuery.trim() ? activeIndex.filter(matchesSearch) : activeIndex)
	);
</script>

<svelte:head><title>cwcorella</title></svelte:head>
<svelte:window onkeydown={handleKeydown} />

{#if adminState.active || archiveState.mode}

<!-- ── reader overlay ─────────────────────────────────────────────────── -->
{#if readerEntry}
	<div class="overlay-backdrop" role="presentation" onclick={closeReader}></div>
	<div class="reader" role="dialog" aria-modal="true">
		<div class="overlay-header">
			<div class="reader-meta">
				<span class="reader-title">{readerEntry.title}</span>
				{#if readerEntry.date && !readerEntry.sealed}<span class="dim">{readerEntry.date}</span>{/if}
				{#if readerEntry.sealed}<span class="sealed-tag">sealed</span>{/if}
			</div>
			<button class="close-btn" onclick={closeReader} aria-label="Close">×</button>
		</div>
		<div class="reader-body">
			{#if readerLoading}
				<p class="status">decrypting…</p>
			{:else if readerEntry.sealed && !archiveState.mode}
				<p class="sealed-message">This entry is sealed until February 13, 2095.</p>
			{:else}
				<h1 class="reader-doc-title">{readerEntry.title}</h1>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				{@html readerHtml}
			{/if}
		</div>
	</div>
{/if}

{#if sharedEntry}
	<div class="overlay-backdrop" role="presentation" onclick={closeReader}></div>
	<div class="reader" role="dialog" aria-modal="true">
		<div class="overlay-header">
			<div class="reader-meta">
				<span class="reader-title">{sharedEntry.title}</span>
				<span class="dim">{sharedEntry.created_at.slice(0, 10)}</span>
				<span class="dim">{offline ? 'snapshot · read-only' : 'shared with VG'}</span>
			</div>
			<button class="close-btn" onclick={closeReader} aria-label="Close">×</button>
		</div>
		<div class="reader-body">
			{#if readerLoading}
				<p class="status">loading…</p>
			{:else}
				<h1 class="reader-doc-title">{sharedEntry.title}</h1>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				{@html readerHtml}
			{/if}
		</div>
	</div>
{/if}

<!-- ── editor overlay ─────────────────────────────────────────────────── -->
{#if editorMode !== 'none' && adminState.active}
	<div class="overlay-backdrop" role="presentation" onclick={closeEditor}></div>
	<div class="editor" role="dialog" aria-modal="true">
		<div class="overlay-header">
			<div class="editor-header-meta">
				<span class="overlay-label">{editorMode === 'create' ? 'new entry' : 'edit entry'}</span>
				{#if editorWhere === 'vg' && editorMode === 'edit'}
					<span class="editor-slug-line dim">shared with VG</span>
				{/if}
				{#if editorMode === 'edit' && editorEntry}
					<span class="editor-slug-line dim">{editorEntry.slug}{editorEntry.date ? ' · ' + editorEntry.date : ''}</span>
				{/if}
			</div>
			<button class="close-btn" onclick={closeEditor} aria-label="Close">×</button>
		</div>
		<div class="editor-body">
			{#if editorLoading}
				<p class="status">decrypting…</p>
			{:else}
				<div class="editor-fields">
					<div class="field-row">
						<label class="field">
							<span class="field-label">title</span>
							<input type="text" bind:value={editorTitle} placeholder="Entry title" />
						</label>
						{#if editorWhere === 'local'}
							<label class="field field-narrow">
								<span class="field-label">date</span>
								<input type="text" bind:value={editorDate} placeholder="YYYY-MM-DD" />
							</label>
						{/if}
					</div>
					{#if editorMode === 'create' && canWrite}
						<label class="field">
							<span class="field-label">where</span>
							<select class="sort-sel" bind:value={editorWhere}>
								<option value="vg">Shared with VG</option>
								<option value="local">Only cwcorella</option>
							</select>
						</label>
					{/if}
					{#if editorWhere === 'vg'}
						<label class="field">
							<span class="field-label">category</span>
							<select class="sort-sel" bind:value={editorCategory}>
								{#if !writable.some((c) => c.id === editorCategory)}<option value={editorCategory}>{categoryName.get(editorCategory) ?? 'unchanged'}</option>{/if}
								{#each writable as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
							</select>
						</label>
					{/if}
					<label class="field">
						<span class="field-label">content (markdown)</span>
						<textarea bind:value={editorContent} rows={20} placeholder="# Title&#10;&#10;Write here…" spellcheck="true"></textarea>
					</label>
				</div>
				<div class="editor-footer">
					{#if editorMode === 'edit' && editorWhere === 'local' && !editorEntry?.sealed}
						<button class="seal-btn" onclick={() => sealConfirmOpen = true} disabled={editorSaving || sealLoading}>
							{sealLoading ? 'sealing…' : 'seal until 2095'}
						</button>
					{/if}
					<button onclick={closeEditor} disabled={editorSaving || sealLoading}>cancel</button>
					<button class="save-btn" onclick={saveEditor} disabled={editorSaving || sealLoading}>
						{editorSaving ? 'saving…' : 'save'}
					</button>
				</div>
			{/if}
		</div>
	</div>
{/if}

<!-- ── seal confirmation modal ───────────────────────────────────────── -->
{#if sealConfirmOpen}
	<div class="overlay-backdrop seal-backdrop" role="presentation" onclick={() => sealConfirmOpen = false}></div>
	<div class="seal-modal" role="dialog" aria-modal="true" aria-label="Seal confirmation">
		<p class="seal-modal-title">Seal this entry until February 13, 2095?</p>
		<p class="seal-modal-body">
			This entry will be encrypted to the drand beacon round that unlocks on your 100th birthday.
			You will not be able to read or edit it until then.<br /><br />
			<strong>If you have not yet sealed an entry:</strong> your current content key will be locked
			into <code>content-key.tlock</code>. Do not change your content key after sealing.<br /><br />
			This cannot be undone.
		</p>
		<div class="seal-modal-actions">
			<button onclick={() => sealConfirmOpen = false}>cancel</button>
			<button class="seal-confirm-btn" onclick={commitSeal}>seal entry →</button>
		</div>
	</div>
{/if}

<!-- ── main page ──────────────────────────────────────────────────────── -->
<div class="page">
	<div class="inner" data-glass>
		<div class="page-header">
			<div class="search-bar">
				<input
					type="text"
					class="search-input"
					placeholder="search entries…"
					bind:value={searchQuery}
					autocomplete="off"
					spellcheck="false"
					aria-label="Search journal entries"
					onkeydown={(e) => { if (e.key === 'Escape') { searchQuery = ''; (e.target as HTMLInputElement).blur(); } }}
				/>
				{#if archiveState.mode}<span class="mode-tag">archive</span>{/if}
			</div>
			<select class="sort-sel" bind:value={sort} aria-label="sort by">
				<option value="newest">Newest</option>
				<option value="oldest">Oldest</option>
				<option value="name">Name</option>
			</select>
			{#if journalIndexState.loaded && adminState.active}
				<button class="new-btn" onclick={startCreate}>+ new</button>
			{/if}
		</div>
		{#if adminState.active}
			{#if shared}
				<div class="filters">
					<select class="sort-sel" bind:value={which} aria-label="which journals" onchange={() => { if (which === 'local') category = ''; }}>
						<option value="all">All</option>
						<option value="shared">Shared with VG</option>
						<option value="local">Only cwcorella</option>
					</select>
					{#if which !== 'local'}
						<select class="sort-sel" bind:value={category} aria-label="category">
							<option value="">Every category</option>
							{#each shared.categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
						</select>
					{/if}
				</div>
			{/if}
			{#if sharedNote}<p class="status">{sharedNote}</p>{/if}
			{#if pending.length}<p class="status held-note">{pending.length} held back from the snapshot, listed first: each looks like it contains a password or key. include adds it to the encrypted backup in this repo; keep out leaves it on VG only.</p>{/if}
			{#if !adminState.libraryToken}<p class="status">add the library token in settings to see the journals shared with VG.</p>{/if}
			{#if indexError}
				<p class="status error">{indexError}</p>
			{:else if !journalIndexState.loaded}
				<Skeleton count={8} label="decrypting index" />
			{:else if journalIndexState.entries.length === 0 && !shared}
				<p class="status">no entries — click + new or run scripts/encrypt-journals.mjs to populate.</p>
			{:else}
				<ul class="list">
					{#each rows as row (row.key)}
						<li>
							{#if 'vg' in row}
								{#if confirmingVg?.id === row.vg.id}
									<div class="entry-row confirm-row">
										<span class="dim">{confirmingVg.action === 'trash' ? `move "${row.name}" to VG's trash?` : `keep "${row.name}" only on cwcorella?`}</span>
										<div class="row-actions">
											<button class="action-btn danger" onclick={() => confirmVg(row.vg)} disabled={moving}>{moving ? '…' : 'confirm'}</button>
											<button class="action-btn" onclick={() => confirmingVg = null}>cancel</button>
										</div>
									</div>
								{:else}
									<div class="entry-row">
										<button class="entry-title-btn" onclick={() => openShared(row.vg)}>
											<span class="entry-title">{row.name}</span>
											<span class="entry-meta">{row.date} · VG{categoryName.get(row.vg.category_id ?? '') ? ` · ${categoryName.get(row.vg.category_id ?? '')}` : ''}</span>
											{#if flagged.has(row.vg.id)}<span class="entry-meta secret-tag">secret? {flagged.get(row.vg.id)!.join(', ')}</span>{/if}
										</button>
										{#if canWrite && heldById.has(row.vg.id)}
											<div class="row-actions">
												<button class="action-btn" onclick={() => startEditShared(row.vg)} title="Edit on VG">edit</button>
												<button class="action-btn" onclick={() => decide(heldById.get(row.vg.id)!, 'include')} title="Add to the encrypted backup in this repo (published, readable with your key). VG is unchanged.">include</button>
												<button class="action-btn" onclick={() => decide(heldById.get(row.vg.id)!, 'exclude')} title="Leave out of the backup. It stays on VG, but you can't read it here when the workstation is down.">keep out</button>
												<button class="action-btn danger" onclick={() => confirmingVg = { id: row.vg.id, action: 'trash' }} title="Move to VG's trash">×</button>
											</div>
										{:else if canWrite}
											<div class="row-actions">
												<button class="action-btn" onclick={() => startEditShared(row.vg)} title="Edit on VG">edit</button>
												<button class="action-btn" onclick={() => confirmingVg = { id: row.vg.id, action: 'keep' }} title="Keep only on cwcorella">keep here</button>
												<button class="action-btn danger" onclick={() => confirmingVg = { id: row.vg.id, action: 'trash' }} title="Move to VG's trash">×</button>
											</div>
										{/if}
									</div>
								{/if}
							{:else}
							{@const entry = row.local}
							{#if confirmingMove === entry.slug}
								<div class="entry-row confirm-row">
									<span class="dim">share "{entry.slug}" with VG?</span>
									<div class="row-actions">
										<button class="action-btn danger" onclick={() => moveToVg(entry)} disabled={moving}>{moving ? '…' : 'confirm'}</button>
										<button class="action-btn" onclick={() => confirmingMove = null}>cancel</button>
									</div>
								</div>
							{:else if confirmingSlug === entry.slug}
								<div class="entry-row confirm-row">
									<span class="dim">delete "{entry.title}"?</span>
									<div class="row-actions">
										<button class="action-btn danger" onclick={() => deleteEntry(entry)} disabled={deleteSaving}>
											{deleteSaving ? '…' : 'confirm'}
										</button>
										<button class="action-btn" onclick={() => confirmingSlug = null}>cancel</button>
									</div>
								</div>
							{:else}
								<div class="entry-row">
									<button class="entry-title-btn" onclick={() => openReader(entry)}>
										{#if entry.sealed}
											<span class="entry-title">{entry.slug}</span>
											<span class="entry-meta sealed-meta">sealed · Feb 13, 2095</span>
										{:else}
											<span class="entry-title">{entry.slug}</span>
											{#if entry.date}<span class="entry-meta">{entry.date}</span>{/if}
										{/if}
									</button>
									<div class="row-actions">
										{#if !entry.sealed}
											<button class="action-btn" onclick={() => startEdit(entry)} title="Edit content">edit</button>
											{#if canWrite}<button class="action-btn" onclick={() => confirmingMove = entry.slug} title="Share with VG">to VG</button>{/if}
										{/if}
										<button class="action-btn danger" onclick={() => confirmingSlug = entry.slug} title="Delete">×</button>
									</div>
								</div>
							{/if}
							{/if}
						</li>
					{/each}
				</ul>
				<p class="count">{rows.length}{rows.length !== rowTotal ? ` of ${rowTotal}` : ''} {rows.length === 1 ? 'entry' : 'entries'}{superseded.size ? ` · ${superseded.size} older ${superseded.size === 1 ? 'copy' : 'copies'} hidden (same text on VG)` : ''}</p>
			{/if}
		{:else if archiveState.mode}
			{#if sharedNote}<p class="status">{sharedNote}</p>{/if}
			{#if shared}
				<ul class="list">
					{#each shared.items.filter((e) => !searchQuery.trim() || e.title.toLowerCase().includes(searchQuery.trim().toLowerCase())) as e (e.id)}
						<li class="entry-row">
							<button class="entry-title-btn" onclick={() => openShared(e)}>
								<span class="entry-title">{e.title}</span>
								<span class="entry-meta">{e.created_at.slice(0, 10)} · VG</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			{#if filteredArchive.length === 0}
				<p class="status">{searchQuery.trim() ? 'no matches.' : 'no entries.'}</p>
			{:else}
				<ul class="list">
					{#each filteredArchive as entry (entry.slug)}
						<li>
							<div class="entry-row">
								<button class="entry-title-btn" onclick={() => openReader(entry)}>
									{#if entry.sealed}
										<span class="entry-title">{entry.slug}</span>
										<span class="entry-meta sealed-meta">sealed · unlocked Feb 13, 2095</span>
									{:else}
										<span class="entry-title">{entry.slug}</span>
										{#if entry.date}<span class="entry-meta">{entry.date}</span>{/if}
									{/if}
								</button>
							</div>
						</li>
					{/each}
				</ul>
				<p class="count">{filteredArchive.length}{filteredArchive.length !== activeIndex.length ? ` of ${activeIndex.length}` : ''} {filteredArchive.length === 1 ? 'entry' : 'entries'}</p>
			{/if}
		{/if}
	</div>
</div>

{:else}

<!-- ── public view (no login) ─────────────────────────────────────────── -->
<div class="page">
	<div class="inner" data-glass>
		<div class="page-header">
			<h1 class="heading">journals</h1>
		</div>
		{#if sealedManifest.length > 0}
			<ul class="list">
				{#each sealedManifest as entry (entry.slug)}
					<li>
						<div class="entry-row">
							<div class="entry-title-btn" style="cursor: default;">
								<span class="entry-title">{entry.title}</span>
								<span class="entry-meta sealed-meta">sealed · unlocks Feb 13, 2095</span>
							</div>
						</div>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="status">private — admin access required.</p>
		{/if}
	</div>
</div>

{/if}

<style>
	/* ── page ─────────────────────────────────────────────── */
	.page {
		min-height: 100vh;
		padding-top: 4rem;
	}
	.page-header {
		display: flex; align-items: center; justify-content: space-between;
		gap: 1rem;
		margin-bottom: 2.5rem;
	}
	.inner {
		position: relative; z-index: 1;
		max-width: 760px; margin: 0 auto;
		padding: 3rem 2rem 6rem;
		background: var(--glass-bg);
		backdrop-filter: var(--glass-blur);
		-webkit-backdrop-filter: var(--glass-blur);
		border: 1px solid var(--glass-border);
		will-change: background, border-color;
	}
	.heading {
		font-family: var(--font-prose);
		font-size: 1rem; font-weight: normal;
		letter-spacing: 0.12em; color: var(--clr-text); margin: 0;
	}
	.search-bar {
		display: flex; align-items: center; gap: 0.75rem;
		flex: 1; min-width: 0;
		background: rgba(var(--ui-rgb), 0.06); border: 1px solid var(--glass-border);
		border-radius: 3px; padding: 0.35rem 0.75rem;
	}
	.secret-tag { color: var(--clr-danger); }
	.filters { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: -1.5rem 0 1.5rem; }
	.sort-sel {
		background: none; border: 1px solid rgba(var(--ui-rgb), 0.28); color: var(--clr-text);
		font-family: var(--font-ui); font-size: 0.62rem; letter-spacing: 0.1em; text-transform: uppercase;
		height: 1.75rem; padding: 0 0.5rem; flex-shrink: 0; cursor: pointer;
	}
	.search-input {
		background: none; border: none; outline: none; flex: 1;
		font-family: var(--font-ui);
		font-size: 0.78rem; letter-spacing: 0.06em;
		color: var(--clr-text); padding: 0.3rem 0;
		caret-color: currentColor;
	}
	.search-input::placeholder { color: var(--clr-text); opacity: 0.45; }
	.mode-tag {
		font-family: var(--font-ui);
		font-size: 0.6rem; letter-spacing: 0.1em;
		color: var(--clr-text); opacity: 0.5;
		white-space: nowrap;
	}
	.new-btn {
		background: none;
		border: 1px solid rgba(var(--ui-rgb), 0.28);
		color: var(--clr-text);
		font-family: var(--font-ui);
		font-size: 0.6rem; letter-spacing: 0.1em; text-transform: uppercase;
		padding: 0.3rem 0.75rem; cursor: pointer; transition: all 0.15s;
	}
	.new-btn:hover { color: var(--clr-text); border-color: rgba(var(--ui-rgb), 0.45); }

	.status { font-family: var(--font-ui); font-size: 0.65rem; letter-spacing: 0.08em; color: var(--clr-text); }
	.status.error { color: var(--clr-danger); }
	/* with a pointer the buttons' hover text says this */
	@media (hover: hover) { .held-note { display: none; } }
	.dim { font-family: var(--font-ui); font-size: 0.6rem; letter-spacing: 0.06em; color: var(--clr-text); }

	/* ── list ─────────────────────────────────────────────── */
	.list { list-style: none; margin: 0; padding: 0; }

	.entry-row {
		display: flex; align-items: center; gap: 1rem;
		border-bottom: 1px solid rgba(var(--ui-rgb), 0.16);
	}
	.confirm-row { gap: 1.5rem; padding: 0.85rem 0; }

	.entry-title-btn {
		flex: 1; background: none; border: none; cursor: pointer;
		text-align: left; padding: 0.85rem 0; transition: color 0.15s;
		display: flex; flex-direction: column; gap: 0.15rem;
	}
	.entry-title-btn:hover .entry-title { color: var(--clr-text); }

	.entry-title {
		font-family: var(--font-prose);
		font-size: 0.95rem; color: var(--clr-text); line-height: 1.4;
	}
	.entry-meta {
		font-family: var(--font-ui);
		font-size: 0.62rem; letter-spacing: 0.06em; color: var(--clr-text);
	}
	.sealed-meta { opacity: 0.55; font-style: italic; }

	.row-actions {
		display: flex; gap: 0.5rem; flex-shrink: 0; margin-left: auto;
	}

	.action-btn {
		background: none; border: none; cursor: pointer;
		font-family: var(--font-ui);
		font-size: 0.52rem; letter-spacing: 0.08em; text-transform: uppercase;
		color: var(--clr-text); padding: 0 0.3rem; transition: color 0.15s;
	}
	.action-btn:hover:not(:disabled) { color: var(--clr-text); }
	.action-btn.danger:hover:not(:disabled) { color: var(--clr-danger); }
	.action-btn:disabled { opacity: 0.4; cursor: not-allowed; }

	.count {
		margin-top: 2rem; font-family: var(--font-ui);
		font-size: 0.62rem; letter-spacing: 0.1em; color: var(--clr-text);
	}

	/* ── overlays shared ──────────────────────────────────── */
	.overlay-backdrop {
		position: fixed; inset: 0; z-index: 299;
		background: var(--backdrop-overlay);
	}
	.overlay-header {
		display: flex; align-items: center; justify-content: space-between;
		padding: 1.2rem 2rem;
		border-bottom: 1px solid rgba(var(--ui-rgb), 0.20);
		flex-shrink: 0;
	}
	.editor-header-meta { display: flex; flex-direction: column; gap: 0.2rem; }
	.editor-slug-line { font-size: 0.58rem; letter-spacing: 0.06em; }
	.overlay-label {
		font-family: var(--font-ui);
		font-size: 0.65rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--clr-text);
	}
	.close-btn {
		background: none; border: none; color: var(--clr-text);
		font-size: 1.4rem; cursor: pointer; padding: 0; line-height: 1; transition: color 0.15s;
	}
	.close-btn:hover { color: var(--clr-text); }

	/* ── reader ───────────────────────────────────────────── */
	.reader {
		position: fixed; inset: 0; z-index: 300;
		background: var(--glass-bg-heavy);
		backdrop-filter: var(--glass-blur-heavy);
		-webkit-backdrop-filter: var(--glass-blur-heavy);
		display: flex; flex-direction: column; overflow: hidden;
	}
	.reader-meta { display: flex; align-items: baseline; gap: 1rem; }
	.reader-title { font-family: var(--font-prose); font-size: 0.95rem; color: var(--clr-text); }
	.sealed-tag {
		font-family: var(--font-ui);
		font-size: 0.55rem; letter-spacing: 0.1em; text-transform: uppercase;
		color: var(--clr-text); opacity: 0.5; font-style: italic;
	}
	.reader-body {
		flex: 1; overflow-y: auto; padding: 2.5rem 3rem;
		max-width: 72ch; margin: 0 auto; width: 100%;
	}
	.sealed-message {
		font-family: var(--font-ui);
		font-size: 0.75rem; letter-spacing: 0.06em; color: var(--clr-text);
		opacity: 0.6; margin-top: 3rem; text-align: center;
	}
	.reader-doc-title {
		font-family: var(--font-prose);
		font-size: 1.3rem; font-weight: normal;
		color: var(--clr-text); margin: 0 0 2rem; line-height: 1.3;
		border-bottom: 1px solid rgba(var(--ui-rgb), 0.25);
		padding-bottom: 1.2rem;
	}
	.reader-body :global(h1), .reader-body :global(h2), .reader-body :global(h3) {
		font-family: var(--font-prose); font-weight: normal;
		color: var(--clr-text); margin: 2rem 0 0.75rem; line-height: 1.3;
	}
	.reader-body :global(h1) { font-size: 1.2rem; }
	.reader-body :global(h2) { font-size: 1rem; }
	.reader-body :global(h3) { font-size: 0.9rem; color: var(--clr-text); }
	.reader-body :global(p) { color: var(--clr-text); font-size: 0.95rem; line-height: 1.85; margin: 0 0 1.1rem; }
	.reader-body :global(blockquote) { border-left: 2px solid rgba(var(--ui-rgb),0.38); margin: 1.2rem 0; padding: 0.1rem 1.2rem; color: var(--clr-text); font-style: italic; }
	.reader-body :global(code) { font-family: var(--font-ui); font-size: 0.82em; background: rgba(var(--ui-rgb),0.12); padding: 0.1em 0.35em; color: var(--clr-text); }
	.reader-body :global(pre) { background: rgba(var(--ui-rgb),0.08); border: 1px solid rgba(var(--ui-rgb),0.20); padding: 1rem 1.2rem; overflow-x: auto; margin: 1.2rem 0; }
	.reader-body :global(ul), .reader-body :global(ol) { color: var(--clr-text); font-size: 0.95rem; line-height: 1.85; padding-left: 1.5rem; margin: 0 0 1rem; }
	.reader-body :global(hr) { border: none; border-top: 1px solid rgba(var(--ui-rgb),0.20); margin: 2rem 0; }

	/* ── editor ───────────────────────────────────────────── */
	.editor {
		position: fixed; inset: 0; z-index: 300;
		background: var(--glass-bg-dark);
		backdrop-filter: var(--glass-blur-heavy);
		-webkit-backdrop-filter: var(--glass-blur-heavy);
		display: flex; flex-direction: column; overflow: hidden;
	}
	/* Dark-panel overrides for shared classes used in editor context */
	.editor .overlay-header { border-bottom-color: rgba(var(--dark-panel-rgb), 0.15); }
	.editor .overlay-label { color: var(--clr-dark-text); }
	.editor .close-btn { color: var(--clr-dark-text); }
	.editor .close-btn:hover { color: var(--clr-dark-text); }
	.editor .dim { color: var(--clr-dark-text); }
	.editor .status { color: var(--clr-dark-text); }
	.editor-body { flex: 1; overflow-y: auto; padding: 1.8rem 2rem; display: flex; flex-direction: column; gap: 1rem; }
	.editor-fields { display: flex; flex-direction: column; gap: 0.9rem; max-width: 860px; }
	.field-row { display: grid; grid-template-columns: 1fr auto; gap: 0.9rem; }
	.field-narrow { width: 160px; }
	.field { display: flex; flex-direction: column; gap: 0.3rem; }
	.field-label { font-family: var(--font-ui); font-size: 0.58rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--clr-dark-text); }
	.editor-fields input[type="text"],
	.editor-fields textarea {
		background: rgba(var(--dark-panel-rgb), 0.06);
		border: 1px solid rgba(var(--dark-panel-rgb), 0.18);
		color: var(--clr-dark-text);
		font-family: var(--font-ui);
		font-size: 0.85rem; padding: 0.45rem 0.6rem; outline: none;
		transition: border-color 0.15s; width: 100%;
	}
	.editor-fields input:focus, .editor-fields textarea:focus { border-color: rgba(var(--dark-panel-rgb), 0.38); }
	.editor-fields textarea { resize: vertical; line-height: 1.6; min-height: 400px; }
	.editor-footer {
		display: flex; gap: 0.5rem; justify-content: flex-end; padding-top: 0.8rem;
		border-top: 1px solid rgba(var(--dark-panel-rgb), 0.12); max-width: 860px;
	}
	.editor-footer button {
		background: none; border: 1px solid rgba(var(--dark-panel-rgb), 0.20);
		color: var(--clr-dark-text); font-family: var(--font-ui);
		font-size: 0.6rem; letter-spacing: 0.08em;
		padding: 0.35rem 0.8rem; cursor: pointer; transition: all 0.15s;
	}
	.editor-footer button:hover:not(:disabled) { color: var(--clr-dark-text); border-color: rgba(var(--dark-panel-rgb), 0.40); }
	.editor-footer button:disabled { opacity: 0.5; cursor: not-allowed; }
	.save-btn { background: rgba(var(--dark-panel-rgb),0.08) !important; border-color: rgba(var(--dark-panel-rgb),0.25) !important; color: var(--clr-dark-text) !important; }
	.seal-btn { margin-right: auto; border-color: rgba(var(--dark-panel-rgb), 0.15) !important; opacity: 0.6; }
	.seal-btn:hover:not(:disabled) { opacity: 1 !important; }

	/* ── seal confirmation modal ──────────────────────────── */
	.seal-backdrop { z-index: 399; }
	.seal-modal {
		position: fixed; top: 50%; left: 50%;
		transform: translate(-50%, -50%);
		z-index: 400;
		background: var(--glass-bg-dark);
		backdrop-filter: var(--glass-blur-heavy);
		-webkit-backdrop-filter: var(--glass-blur-heavy);
		border: 1px solid var(--glass-border-dark);
		padding: 2rem;
		width: min(480px, 90vw);
		display: flex; flex-direction: column; gap: 1.2rem;
	}
	.seal-modal-title {
		font-family: var(--font-ui);
		font-size: 0.7rem; letter-spacing: 0.12em; text-transform: uppercase;
		color: var(--clr-dark-text); margin: 0;
	}
	.seal-modal-body {
		font-family: var(--font-ui);
		font-size: 0.65rem; line-height: 1.75; letter-spacing: 0.03em;
		color: var(--clr-dark-text); opacity: 0.8; margin: 0;
	}
	.seal-modal-body code {
		background: rgba(255,255,255,0.08);
		padding: 0.1em 0.3em;
		font-size: 0.9em;
	}
	.seal-modal-actions {
		display: flex; gap: 0.5rem; justify-content: flex-end;
		padding-top: 0.8rem;
		border-top: 1px solid rgba(255,255,255,0.08);
	}
	.seal-modal-actions button {
		background: none; border: 1px solid rgba(255,255,255,0.15);
		color: var(--clr-dark-text); font-family: var(--font-ui);
		font-size: 0.6rem; letter-spacing: 0.08em;
		padding: 0.4rem 0.9rem; cursor: pointer; transition: all 0.15s;
	}
	.seal-modal-actions button:hover { border-color: rgba(255,255,255,0.30); }
	.seal-confirm-btn { background: rgba(255,255,255,0.06) !important; }

	@media (max-width: 480px) {
		.page { padding-top: 4.5rem; }
		.reader-body { padding: 1.5rem 1.25rem; }
		.field-row { grid-template-columns: 1fr; }
		.field-narrow { width: 100%; }
		.inner { padding: 1.5rem 1.25rem 4rem; }
		.overlay-header { padding: 1rem 1.25rem; }
		.editor-body { padding: 1.25rem; }
	}
</style>
