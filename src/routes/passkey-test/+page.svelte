<!--
  Throwaway check: can this device's passkey derive a stable secret (WebAuthn PRF)?
  It reads and writes no real keys. Delete once passkey sign-in is decided.
-->
<script lang="ts">
	const STORE = 'cwc-prf-test';
	const salt = new TextEncoder().encode('cwc-prf-test-v1');
	let log = $state<string[]>([]);
	let busy = $state(false);

	const say = (line: string) => log.push(line);
	const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
	const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
	const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
	const load = (): { id?: string; print?: string } => JSON.parse(localStorage.getItem(STORE) ?? '{}');
	// Only a fingerprint of the test output is kept, to compare between sign-ins.
	const fingerprint = async (b: BufferSource) =>
		b64(await crypto.subtle.digest('SHA-256', b)).slice(0, 12);

	async function compare(out: BufferSource) {
		const saved = load();
		const print = await fingerprint(out);
		if (!saved.print) {
			localStorage.setItem(STORE, JSON.stringify({ ...saved, print }));
			say(`secret received (${print}). Reload the page and sign in again to check it repeats.`);
		} else if (saved.print === print) {
			say(`PASS: same secret as before (${print}).`);
		} else {
			say(`FAIL: secret changed (${saved.print} then ${print}).`);
		}
	}

	async function run(step: () => Promise<void>) {
		busy = true;
		try {
			await step();
		} catch (e) {
			say(`error: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
		}
		busy = false;
	}

	const create = () =>
		run(async () => {
			const cred = (await navigator.credentials.create({
				publicKey: {
					rp: { id: location.hostname, name: location.hostname },
					user: { id: random(16), name: 'prf-test', displayName: 'PRF test (delete me)' },
					challenge: random(32),
					pubKeyCredParams: [
						{ type: 'public-key', alg: -7 },
						{ type: 'public-key', alg: -257 }
					],
					authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
					extensions: { prf: { eval: { first: salt } } }
				}
			})) as PublicKeyCredential;
			localStorage.setItem(STORE, JSON.stringify({ id: b64(cred.rawId) }));
			const prf = cred.getClientExtensionResults().prf;
			say(`passkey created. PRF enabled: ${prf?.enabled ?? 'not reported'}`);
			if (prf?.results) await compare(prf.results.first);
		});

	const signIn = () =>
		run(async () => {
			const { id } = load();
			const cred = (await navigator.credentials.get({
				publicKey: {
					rpId: location.hostname,
					challenge: random(32),
					allowCredentials: id ? [{ type: 'public-key', id: unb64(id) }] : [],
					userVerification: 'required',
					extensions: { prf: { eval: { first: salt } } }
				}
			})) as PublicKeyCredential;
			const first = cred.getClientExtensionResults().prf?.results?.first;
			if (first) await compare(first);
			else say('FAIL: signed in, but no PRF secret came back.');
		});
</script>

<svelte:head><title>passkey test</title><meta name="robots" content="noindex" /></svelte:head>

<main data-glass>
	<h1>passkey test</h1>
	<p>Uses no real keys. 1: create. 2: reload, then sign in. You want PASS.</p>
	<button onclick={create} disabled={busy}>1. create test passkey</button>
	<button onclick={signIn} disabled={busy}>2. sign in with it</button>
	<ul>
		{#each log as line, i (i)}<li>{line}</li>{/each}
	</ul>
	<p>Afterwards, delete "PRF test" in the Passwords app.</p>
</main>

<style>
	main {
		max-width: 480px;
		margin: 5rem auto;
		padding: 1.5rem;
		background: var(--glass-bg-heavy);
		border: 1px solid var(--glass-border);
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		overflow-wrap: anywhere;
	}
	button {
		min-height: 44px;
		font: inherit;
		color: inherit;
		background: none;
		border: 1px solid rgba(var(--ui-rgb), 0.6);
	}
</style>
