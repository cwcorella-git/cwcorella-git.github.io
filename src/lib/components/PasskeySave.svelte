<!-- Settings section: keep the current admin secrets behind a passkey. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { adminState } from '$lib/admin/state.svelte';
	import { commitFiles, getRawFile } from '$lib/admin/github';
	import { toast } from '$lib/admin/toast.svelte';
	import * as passkey from '$lib/admin/passkey';

	let saved = $state<passkey.PasskeyEntry[]>([]);
	let busy = $state(false);
	/** made but not yet asked for its secret */
	let pending = $state('');

	onMount(async () => {
		saved = await passkey.deployedEntries();
	});

	const missing = $derived(
		[!adminState.pat && 'the GitHub PAT', !adminState.libraryToken && 'the library token'].filter(Boolean)
	);

	async function store(id: string, prf: BufferSource) {
		const sealed = await passkey.seal(prf, {
			key: adminState.contentKey,
			mode: adminState.keyMode,
			pat: adminState.pat,
			libraryToken: adminState.libraryToken
		});
		const entry = { id, rp: location.hostname, created: new Date().toISOString(), ...sealed };
		const current = passkey.parseEntries(await getRawFile(adminState.pat, passkey.PASSKEY_PATH));
		const all = passkey.upsert(current, entry);
		await commitFiles(
			adminState.pat,
			[{ path: passkey.PASSKEY_PATH, content: passkey.serialize(all) }],
			'admin: save passkey sign-in'
		);
		saved = all.filter((e) => e.rp === location.hostname);
		pending = '';
		toast.success('Saved. Passkey sign-in works after the deploy, about a minute.');
	}

	async function run(step: () => Promise<void>) {
		busy = true;
		try {
			await step();
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Passkey failed.');
		} finally {
			busy = false;
		}
	}

	const create = () =>
		run(async () => {
			const made = await passkey.createPasskey();
			if (made.prf) await store(made.id, made.prf);
			else pending = made.id;
		});

	const reuse = () =>
		run(async () => {
			const got = await passkey.usePasskey(pending ? [pending] : saved.map((e) => e.id));
			await store(got.id, got.prf);
		});
</script>

<p class="label">passkey sign-in</p>
{#if !adminState.pat}
	<p class="hint">Add the GitHub PAT above first: saving needs it.</p>
{:else}
	{#if missing.length}<p class="hint">Not loaded, so not saved: {missing.join(', ')}.</p>{/if}
	<div class="row">
		{#if pending}
			<button onclick={reuse} disabled={busy}>finish saving</button>
		{:else}
			<button onclick={create} disabled={busy}>new passkey</button>
			{#if saved.length}
				<button onclick={reuse} disabled={busy}>update saved keys</button>
			{/if}
		{/if}
	</div>
{/if}

<style>
	.label {
		margin: 0;
		font-size: 0.6rem;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--clr-dark-text);
		opacity: 0.6;
	}
	.hint { margin: 0; font-size: 0.65rem; color: var(--clr-dark-text); }
	.row { display: flex; gap: 0.5rem; flex-wrap: wrap; }
	button {
		min-height: 36px;
		padding: 0.3rem 0.7rem;
		font-family: var(--font-ui);
		font-size: 0.65rem;
		color: var(--clr-dark-text);
		background: rgba(var(--dark-panel-rgb), 0.08);
		border: 1px solid rgba(var(--dark-panel-rgb), 0.25);
		cursor: pointer;
	}
	button:disabled { opacity: 0.5; }
</style>
