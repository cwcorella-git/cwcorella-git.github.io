<script lang="ts">
	import '$lib/styles/popups.css';
	import { onMount } from 'svelte';
	import favicon from '$lib/assets/favicon.svg';
	import { page } from '$app/stores';
	import { afterNavigate } from '$app/navigation';
	import { adminState, bookFormState, writeQueue, ADMIN_SEQUENCE } from '$lib/admin/state.svelte';
	import { navState } from '$lib/nav/navState.svelte';
	import { visibleItems } from '$lib/nav/navLogic';
	import { themeState } from '$lib/admin/theme.svelte';
	import { archiveState } from '$lib/admin/archive.svelte';
	import { isUnlockDay } from '$lib/admin/tlock';
	import { toast } from '$lib/admin/toast.svelte';
	import AdminDrawer from '$lib/components/AdminDrawer.svelte';
	import AdminToolbar from '$lib/components/AdminToolbar.svelte';
	import AdminPanel from '$lib/components/AdminPanel.svelte';
	import { adminPanel } from '$lib/admin/panel.svelte';
	import BookForm from '$lib/components/BookForm.svelte';
	import Toasts from '$lib/components/Toasts.svelte';
	import MusicBar from '$lib/components/MusicBar.svelte';
	import { player } from '$lib/music/player.svelte';
	import Sky from '$lib/components/Sky.svelte';
	import Garden from '$lib/components/Garden.svelte';
	import ThoughtLayer from '$lib/components/ThoughtLayer.svelte';

	let { children } = $props();

	const navLinks = $derived(visibleItems(navState.items, adminState.active || archiveState.mode));

	const commitHash = (import.meta.env['VITE_COMMIT_HASH'] as string | undefined)?.slice(0, 7) ?? '';

	let drawerRef: AdminDrawer;
	// The links collapse into a menu whenever they do not fit, whatever their number.
	let navSlot = $state<HTMLElement>();
	let navRow = $state<HTMLElement>();
	let navCollapsed = $state(false);
	let navMenuOpen = $state(false);

	// Signing out ends playback: the stream links are admin-only.
	$effect(() => { if (!adminState.active) player.stop(); });
	$effect(() => {
		if (!navSlot || !navRow) return;
		const slot = navSlot;
		const row = navRow;
		const measure = () => {
			navCollapsed = row.scrollWidth > slot.clientWidth + 1;
			if (!navCollapsed) navMenuOpen = false;
		};
		const resize = new ResizeObserver(measure);
		resize.observe(slot);
		resize.observe(row);
		const edits = new MutationObserver(measure);
		edits.observe(row, { childList: true, subtree: true, characterData: true });
		document.fonts.ready.then(measure);
		return () => {
			resize.disconnect();
			edits.disconnect();
		};
	});
	let buffer = '';
	// The page scrolls inside .page-content, which starts below the header, so
	// nothing passes behind it. SvelteKit only resets the window's scroll, so the
	// same is done here for that box.
	let navHeight = $state(0);
	let scroller = $state<HTMLElement>();
	afterNavigate(({ from, to, type }) => {
		if (from?.url.pathname === to?.url.pathname) return;
		if (type !== 'popstate') scroller?.scrollTo(0, 0);
		scroller?.focus({ preventScroll: true }); // arrow and space keys scroll it
	});
	export const snapshot = {
		capture: () => scroller?.scrollTop ?? 0,
		restore: (top: number) => requestAnimationFrame(() => scroller?.scrollTo(0, top))
	};
	let logoutConfirmOpen = $state(false);

	async function confirmLogout() {
		logoutConfirmOpen = false;
		adminPanel.open = false;
		await adminState.logout();
	}

	function handleKeydown(e: KeyboardEvent) {
		const tag = (e.target as HTMLElement).tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA') return;
		if (e.key === 'Escape') {
			if (logoutConfirmOpen) logoutConfirmOpen = false;
			else adminPanel.open = false;
			return;
		}
		buffer = (buffer + e.key).slice(-ADMIN_SEQUENCE.length);
		if (buffer === ADMIN_SEQUENCE) {
			e.preventDefault();
			drawerRef.trigger();
			buffer = '';
		}
	}

	onMount(() => {
		// Sent by the home footer's press-and-hold.
		const openLogin = () => drawerRef.trigger();
		window.addEventListener('cwc:admin', openLogin);
		return () => window.removeEventListener('cwc:admin', openLogin);
	});

	onMount(async () => {
		themeState.restoreFromStorage();
		await adminState.restoreFromSession();
		const restored = writeQueue.restoreFromDraft();
		if (restored > 0) toast.success(`draft restored — pending sync`);
		if (isUnlockDay()) await archiveState.tryUnlock();
	});

	function handleBookSaved() {
		bookFormState.close();
	}
</script>

<svelte:head>
	<link rel="icon" type="image/svg+xml" href={favicon} />
</svelte:head>

<svelte:window
	onkeydown={handleKeydown}
	onclick={(e) => {
		if (navMenuOpen && !navSlot?.contains(e.target as Node)) navMenuOpen = false;
	}}
/>

<Sky />
<!-- ink is the VG-fidelity palette (rulings R8): nothing behind its panels. -->
{#if themeState.active !== 'ink'}<Garden />{/if}
<AdminDrawer bind:this={drawerRef} />
<ThoughtLayer />
<Toasts />
<MusicBar />

{#if bookFormState.open}
	<BookForm
		book={bookFormState.book}
		onClose={() => bookFormState.close()}
		onSaved={handleBookSaved}
	/>
{/if}

<nav data-glass bind:offsetHeight={navHeight}>
	<div class="nav-items">
		<div class="nav-slot" bind:this={navSlot}>
			<div class="nav-links" class:collapsed={navCollapsed} bind:this={navRow}>
				{#each navLinks as item (item.id)}
					<a href={item.href} class:active={$page.url.pathname === item.href}>{item.label}</a>
				{/each}
			</div>
			{#if navCollapsed}
				<button class="nav-toggle" aria-expanded={navMenuOpen} onclick={() => (navMenuOpen = !navMenuOpen)}>
					{navLinks.find((i) => i.href === $page.url.pathname)?.label ?? 'menu'} ▾
				</button>
				{#if navMenuOpen}
					<div class="nav-menu">
						{#each navLinks as item (item.id)}
							<a href={item.href} class:active={$page.url.pathname === item.href} onclick={() => (navMenuOpen = false)}>{item.label}</a>
						{/each}
					</div>
				{/if}
			{/if}
		</div>
		<AdminToolbar />
	</div>
</nav>

{#if logoutConfirmOpen}
	<div class="logout-backdrop" role="presentation" onclick={() => logoutConfirmOpen = false}></div>
	<div class="logout-modal" role="dialog" aria-modal="true" aria-label="Confirm logout">
		<p class="logout-title">log out?</p>
		{#if writeQueue.isDirty}
			<p class="logout-warn">you have unsynced changes — they will be lost.</p>
		{/if}
		<div class="logout-actions">
			<button class="logout-cancel" onclick={() => logoutConfirmOpen = false}>cancel</button>
			<button class="logout-confirm" onclick={confirmLogout}>× logout</button>
		</div>
	</div>
{/if}

{#if adminState.active && adminPanel.open}
	<AdminPanel onLogoutRequest={() => (logoutConfirmOpen = true)} />
{/if}

<div class="page-content" tabindex="-1" bind:this={scroller} style:top={navHeight ? `${navHeight}px` : null}>
	{@render children()}
	{#if player.current}<div class="music-gap" aria-hidden="true"></div>{/if}
</div>

{#if commitHash}
	<span class="build-hash">{commitHash}</span>
{/if}

<style>
	.music-gap { height: 7rem; }
	@font-face {
		font-family: 'Kalinga';
		src: url('/fonts/kalinga.ttf') format('truetype');
		font-weight: normal;
		font-style: normal;
		font-display: swap;
	}
	@font-face {
		font-family: 'Kalinga';
		src: url('/fonts/kalinga-bold.ttf') format('truetype');
		font-weight: bold;
		font-style: normal;
		font-display: swap;
	}
	/* UI face. Self-hosted, OFL (static/fonts/LibreFranklin-OFL.txt); replaced
	   Courier New on 2026-10-21, because monospace labels read as generated. */
	@font-face {
		font-family: 'Libre Franklin';
		src: url('/fonts/libre-franklin-latin-wght.woff2') format('woff2');
		font-weight: 100 900;
		font-style: normal;
		font-display: swap;
	}

	:global(:root) {
		/* Fonts */
		--font-prose: 'Kalinga', Georgia, serif;
		--font-ui:    'Libre Franklin', 'Helvetica Neue', Arial, sans-serif;

		/* Typography */
		--lh-prose: 1.9;

		/* Timing */
		--t-theme:  1.5s;   /* day/night transitions on glass + text */
		--t-ui:     0.15s;  /* hover / interactive micro-transitions */
		--t-reveal: 0.4s;   /* page panel fade-in (FOUC mask) */

		/* Seed: light-context chrome (borders, subtle fills, glass tint in rgba()) */
		/* [theme: --ui-rgb] amber=160,120,60 | sky=140,168,210 | dusk=148,110,178 | neutral=128,128,128 */
		--ui-rgb: 128, 128, 128;

		/* Seed: dark-panel chrome (inputs, buttons, separators inside dark overlays) */
		/* [theme: --dark-panel-rgb] amber=200,152,64 | sky=90,130,200→22,28,62 (adaptive) | dusk=175,130,205 | neutral=255,255,255 */
		--dark-panel-rgb: 255, 255, 255;

		/* Glass — light (day defaults; updated per-frame by Sky.svelte) */
		--glass-bg:         rgba(255, 255, 255, 0.22);
		--glass-bg-heavy:   rgba(255, 255, 255, 0.78);
		--glass-border:     rgba(255, 255, 255, 0.40);
		--glass-blur:       blur(22px);
		--glass-blur-heavy: blur(28px);
		--glass-blur-nav:   blur(20px);

		/* Glass — dark panels (admin, toasts, dropdowns) */
		/* [theme: --glass-bg-dark] amber=rgba(20,13,3,0.88) | sky=rgba(12,18,42,0.86) | dusk=rgba(24,14,36,0.88) | neutral=rgba(10,12,16,0.78) */
		--glass-bg-dark:     rgba(10, 12, 16, 0.78);
		--glass-border-dark: rgba(200, 210, 220, 0.15);

		/* Glass — nav (day default; updated per-frame by Sky.svelte) */
		--glass-nav-bg: rgba(255, 255, 255, 0.30);

		/* Text — light context (day default; updated per-frame by Sky.svelte)        */
		/* One color for all text; hierarchy via size / weight / spacing, not shade.      */
		/* [theme: day val] amber=#3d2e1a | sky=#0c1020 | dusk=#c0b4d2 | neutral=#080808 */
		--clr-text: #080808;

		/* Text — dark panels (BookForm, AdminDrawer, YearPicker, Toasts, InlineEditor) */
		/* [theme: --clr-dark-text] amber=#c8b890 | sky=#b8c8e4 | dusk=#c0b4d0 | neutral=#c0c4c8 */
		--clr-dark-text: #c0c4c8;

		/* Metadata text: an explicit colour, set per palette (theme.svelte.ts /
		   Sky.svelte) at >= 4.5:1 against its panel. Never dim with opacity. */
		--clr-meta: #4a4a50;

		/* Semantic colors */
		--clr-danger:       #c07050;
		--clr-danger-muted: #8a4040;
		--clr-success:      #70b880;

		/* Backdrop overlay (modals) */
		--backdrop-overlay: rgba(0, 0, 0, 0.45);

		/* Body background (canvas fallback before Sky.svelte paints) */
		/* [theme: --body-bg] amber=#0c0902 | sky=#c0cede | dusk=#0e0a16 | neutral=#d8d8d8 */
		--body-bg: #d8d8d8;
	}

	:global(*, *::before, *::after) { box-sizing: border-box; }
	/* Buttons don't inherit font by default in browsers — fix globally */
	:global(button, input, textarea, select) { font: inherit; }
	:global(body, html) {
		margin: 0; padding: 0;
		background: var(--body-bg); /* fallback before canvas paints */
		color: var(--clr-text);
		font-family: var(--font-prose);
		-webkit-font-smoothing: antialiased;
	}
	:global(a) { color: inherit; }
	/* All page content sits above the sky canvas */
	:global(.page), :global(main), :global(.inner) {
		position: relative;
		z-index: 1;
	}
	/* Theme changes are instant (no transitions) */

	nav {
		position: fixed;
		inset: 0 0 auto 0;
		z-index: 100;
		padding: 1.2rem 2rem;
		display: flex;
		flex-wrap: nowrap;
		gap: 0.6rem;
		align-items: center;
		background: transparent;
		isolation: isolate;
	}
	/* Keep nav glass as a sibling layer: backdrop-filter on nav itself creates a
	   backdrop root that prevents dropdown descendants from blurring the page. */
	nav::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: var(--glass-nav-bg);
		backdrop-filter: var(--glass-blur-nav);
		-webkit-backdrop-filter: var(--glass-blur-nav);
		border-bottom: 1px solid var(--glass-border);
		pointer-events: none;
	}
	/* nav-items holds all links + toolbar; fades independently */
	.nav-items {
		display: flex;
		gap: 2rem;
		align-items: center;
		flex: 1;
		min-width: 0;
		transition: opacity 0.4s;
	}
	.nav-slot { flex: 1; min-width: 0; position: relative; }
	.nav-links {
		display: flex;
		gap: 2rem;
		align-items: center;
		overflow: hidden;
		white-space: nowrap;
	}
	.nav-links a { flex-shrink: 0; }
	/* kept in layout so it can still be measured */
	.nav-links.collapsed { visibility: hidden; height: 0; }
	.nav-toggle {
		background: none;
		border: 1px solid var(--glass-border);
		color: var(--clr-text);
		font-family: var(--font-ui);
		font-size: 0.82rem;
		padding: 0.3rem 0.7rem;
		min-height: 36px;
		cursor: pointer;
	}
	.nav-menu {
		position: absolute;
		top: calc(100% + 0.5rem);
		left: 0;
		min-width: 11rem;
		max-height: 75vh;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		background: var(--glass-bg-dark);
		border: 1px solid var(--glass-border-dark);
		backdrop-filter: var(--glass-blur-heavy);
		-webkit-backdrop-filter: var(--glass-blur-heavy);
	}
	.nav-menu a {
		color: var(--clr-dark-text);
		padding: 0.75rem 1rem;
		opacity: 0.8;
	}
	.nav-menu a.active { opacity: 1; background: rgba(var(--dark-panel-rgb), 0.12); }
	nav a {
		font-size: 0.82rem;
		color: var(--clr-text);
		text-decoration: none;
		transition: color var(--t-ui);
		letter-spacing: 0.02em;
		opacity: 0.65;
	}
	nav a:hover { opacity: 1; }
	nav a.active { opacity: 1; }

	/* No z-index: a stacking context here would trap the overlays under the header. */
	.page-content {
		position: absolute;
		inset: 4.2rem 0 0 0;
		overflow-y: auto;
		outline: none;
	}
	.page-content :global(.page) { padding-top: 0; min-height: 100%; }
	/* overlays lock scrolling on body or html; this box has to follow */
	:global(body[style*='overflow: hidden']) .page-content { overflow: hidden; }

	/* ── logout confirmation modal ─────────────────────────── */
	.logout-backdrop {
		position: fixed; inset: 0; z-index: 400;
		background: var(--backdrop-overlay);
	}
	.logout-modal {
		position: fixed; top: 50%; left: 50%;
		transform: translate(-50%, -50%);
		z-index: 401;
		background: var(--glass-bg-dark);
		backdrop-filter: var(--glass-blur);
		-webkit-backdrop-filter: var(--glass-blur);
		border: 1px solid var(--glass-border-dark);
		padding: 1.6rem 1.8rem;
		width: min(300px, 90vw);
		display: flex; flex-direction: column; gap: 0.9rem;
	}
	.logout-title {
		font-family: var(--font-ui);
		font-size: 0.68rem; letter-spacing: 0.12em; text-transform: uppercase;
		color: var(--clr-dark-text); margin: 0;
	}
	.logout-warn {
		font-family: var(--font-ui);
		font-size: 0.62rem; line-height: 1.6; letter-spacing: 0.03em;
		color: var(--clr-danger); margin: 0;
	}
	.logout-actions {
		display: flex; gap: 0.5rem; justify-content: flex-end;
		padding-top: 0.6rem;
		border-top: 1px solid rgba(var(--dark-panel-rgb), 0.15);
	}
	.logout-cancel, .logout-confirm {
		background: none;
		border: 1px solid rgba(var(--dark-panel-rgb), 0.22);
		color: var(--clr-dark-text);
		font-family: var(--font-ui);
		font-size: 0.6rem; letter-spacing: 0.08em;
		padding: 0.35rem 0.8rem; cursor: pointer;
		transition: all var(--t-ui);
	}
	.logout-cancel:hover  { border-color: rgba(var(--dark-panel-rgb), 0.45); }
	.logout-confirm { color: var(--clr-danger); border-color: rgba(var(--dark-panel-rgb), 0.22); }
	.logout-confirm:hover { border-color: var(--clr-danger); }

	.build-hash {
		position: fixed;
		bottom: 0.75rem;
		right: 0.9rem;
		z-index: 10;
		font-family: var(--font-ui);
		font-size: 0.48rem;
		letter-spacing: 0.1em;
		color: var(--clr-text);
		opacity: 0.22;
		pointer-events: auto;
		cursor: text;
	}

	@media (max-width: 480px) {
		nav { padding: 0.85rem 1rem; }
		.nav-items { gap: 0.6rem; }
	}
</style>
