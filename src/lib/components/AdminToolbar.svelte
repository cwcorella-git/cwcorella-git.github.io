<script lang="ts">
	import { adminState, writeQueue } from '$lib/admin/state.svelte';
	import { toast } from '$lib/admin/toast.svelte';
	import { themeState } from '$lib/admin/theme.svelte';
	import { adminPanel } from '$lib/admin/panel.svelte';

	async function handleSync() {
		const wasError = writeQueue.status === 'error';
		await writeQueue.flush();
		// The queue toasts on entering error; a manual retry that fails again still deserves one.
		if (wasError && writeQueue.status === 'error') {
			toast.error(writeQueue.error || 'Sync failed.');
		}
	}
</script>

<div class="toolbar">
	{#if adminState.active}
		{#if writeQueue.status === 'dirty'}
			<button class="sync-btn dirty" onclick={handleSync}>● <span class="btn-label">sync</span></button>
		{:else if writeQueue.status === 'saving'}
			<button class="sync-btn saving" disabled>… <span class="btn-label">syncing</span></button>
		{:else if writeQueue.status === 'error'}
			<button class="sync-btn error" onclick={handleSync} title={writeQueue.error}>⚠ <span class="btn-label">retry</span></button>
		{/if}
	{/if}

	<!-- Everyone: one tap between sky and ink. -->
	<button
		class="bar-btn"
		class:active={themeState.active === 'ink'}
		onclick={() => themeState.applyPalette(themeState.active === 'ink' ? 'sky' : 'ink')}
		aria-pressed={themeState.active === 'ink'}
		aria-label="Dark theme"
	>◐ <span class="btn-label">{themeState.active === 'ink' ? 'sky' : 'ink'}</span></button>

	{#if adminState.active}
		<button
			class="bar-btn"
			class:active={adminPanel.open}
			onclick={() => (adminPanel.open = !adminPanel.open)}
			aria-expanded={adminPanel.open}
			aria-label="Admin"
		>⊙ <span class="btn-label">admin</span></button>
	{/if}
</div>

<style>
	.toolbar {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		flex-shrink: 0;
	}

	button {
		background: none;
		border: 1px solid var(--glass-border);
		color: var(--clr-text);
		font-family: var(--font-ui);
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		padding: 0.25rem 0.55rem;
		cursor: pointer;
		transition: all var(--t-ui);
		opacity: 0.7;
		white-space: nowrap;
		display: inline-flex;
		align-items: center;
		gap: 0.3em;
		line-height: 1;
	}
	button:hover:not(:disabled) { opacity: 1; }
	button:disabled { opacity: 0.4; cursor: not-allowed; }

	.sync-btn.dirty  { opacity: 1; }
	.sync-btn.saving { opacity: 0.5; }
	.sync-btn.error  {
		color: var(--clr-danger);
		border-color: rgba(190, 80, 60, 0.45);
		opacity: 1;
	}
	.sync-btn.error:hover { border-color: rgba(190, 80, 60, 0.7); }

	.bar-btn.active {
		opacity: 1;
		background: rgba(var(--ui-rgb), 0.10);
	}

	/* Icon-only at narrow widths */
	@media (max-width: 580px) {
		.btn-label { display: none; }
		button { padding: 0.25rem 0.5rem; }
		.toolbar { gap: 0.35rem; }
	}
</style>
