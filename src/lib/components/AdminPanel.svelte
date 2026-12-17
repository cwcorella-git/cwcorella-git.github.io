<script lang="ts">
	// Everything admin adjusts, in one docked panel. It stays open while the page
	// is clicked or scrolled, so a change can be judged against the scene.
	import { adminState } from '$lib/admin/state.svelte';
	import { adminPanel, type AdminTab } from '$lib/admin/panel.svelte';
	import { pendingChanges, publishAll } from '$lib/admin/publish.svelte';
	import { navState } from '$lib/nav/navState.svelte';
	import { toast } from '$lib/admin/toast.svelte';
	import LookTab from './LookTab.svelte';
	import NavTab from './NavTab.svelte';
	import KeysTab from './KeysTab.svelte';

	let { onLogoutRequest }: { onLogoutRequest: () => void } = $props();

	const TABS: AdminTab[] = ['look', 'nav', 'keys'];
	const pending = $derived(pendingChanges());
	let peek = $state(false);
	let confirming = $state(false);
	let publishing = $state(false);

	// "hide page" clears the cards away to see the garden; only on the look tab.
	$effect(() => {
		document.documentElement.classList.toggle('scene-peek', peek && adminPanel.tab === 'look');
		return () => document.documentElement.classList.remove('scene-peek');
	});

	async function publish() {
		publishing = true;
		try {
			await publishAll();
			confirming = false;
			toast.success('Published — live after the next deploy.');
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Publish failed.');
		} finally {
			publishing = false;
		}
	}
</script>

<aside class="admin popup-glass" class:short={adminPanel.tab === 'look'} aria-label="Admin">
	<header>
		<div class="tabs" role="tablist">
			{#each TABS as t (t)}
				<button role="tab" class="tab-btn" class:on={adminPanel.tab === t} aria-selected={adminPanel.tab === t}
					onclick={() => (adminPanel.tab = t)}>{t}</button>
			{/each}
		</div>
		{#if adminPanel.tab === 'look'}
			<button class="chip" onclick={() => (peek = !peek)}>{peek ? 'show page' : 'hide page'}</button>
		{/if}
		<button class="chip" onclick={() => (adminPanel.open = false)} aria-label="Close admin panel">×</button>
	</header>

	<div class="body">
		{#if adminPanel.tab === 'look'}
			<LookTab />
		{:else if adminPanel.tab === 'nav'}
			<NavTab />
		{:else}
			<KeysTab {onLogoutRequest} />
		{/if}
	</div>

	{#if pending.length}
		<footer>
			{#if confirming}
				<p>
					publish {pending.join(', ')} for every visitor?
					{#if navState.goingPublic.length}
						<strong>newly public: {navState.goingPublic.map((i) => i.label).join(', ')}.</strong>
					{/if}
				</p>
				<button class="chip" onclick={() => (confirming = false)} disabled={publishing}>no</button>
				<button class="chip on" onclick={publish} disabled={publishing}>{publishing ? 'publishing…' : 'yes, publish'}</button>
			{:else}
				<p>unpublished: {pending.join(', ')}</p>
				<button class="chip on" onclick={() => (confirming = true)} disabled={!adminState.pat}
					title={adminState.pat ? '' : 'set a GitHub PAT under keys first'}>publish</button>
			{/if}
		</footer>
	{/if}
</aside>

<style>
	.admin {
		position: fixed;
		top: 67px;
		right: 16px;
		z-index: 120;
		width: min(300px, calc(100vw - 32px));
		max-height: calc(100dvh - 83px);
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 11px 13px;
		font-family: var(--font-ui);
		color: var(--clr-dark-text);
		/* the panel's own type stays fixed while the text sliders change the page */
		font-size: 13px;
		font-weight: 400;
		text-shadow: none;
	}
	@media (max-width: 520px) {
		.admin { left: 16px; right: 16px; width: auto; top: auto; bottom: 16px; max-height: 75dvh; }
		/* leave the garden in view while tuning it */
		.admin.short { max-height: 55dvh; }
	}
	.body { overflow-y: auto; overscroll-behavior: contain; min-height: 0; }
	header, footer { display: flex; align-items: center; gap: 6px; }
	.tabs { display: flex; margin-right: auto; }
	.tab-btn, .chip {
		background: none;
		border: 1px solid rgba(var(--dark-panel-rgb), 0.22);
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.tab-btn { font-size: 0.8em; padding: 5px 11px; opacity: 0.6; }
	.tab-btn + .tab-btn { border-left: none; }
	.tab-btn.on { opacity: 1; background: rgba(var(--dark-panel-rgb), 0.18); }
	.chip { font-size: 0.72em; padding: 4px 9px; }
	.chip.on { background: rgba(var(--dark-panel-rgb), 0.18); border-color: rgba(var(--dark-panel-rgb), 0.5); }
	.chip:disabled { opacity: 0.45; cursor: default; }
	footer { border-top: 1px solid rgba(var(--dark-panel-rgb), 0.18); padding-top: 8px; flex-wrap: wrap; }
	footer p { margin: 0 auto 0 0; font-size: 0.72em; max-width: 100%; }
	:global(html.scene-peek .page-content) { visibility: hidden; }
</style>
