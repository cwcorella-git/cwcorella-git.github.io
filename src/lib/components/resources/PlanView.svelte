<script lang="ts">
	import { licenseLabel, toMarkdown, toCsv, type AssetDetail, type AssetRow } from '$lib/assetsLogic';
	import { simplePrice, type Patch } from '$lib/assetEdits';
	import type { PrivateData } from '$lib/privateAssets';
	import { download } from '$lib/download';

	let { priv, byId, details, hrefFor, onedit }: {
		priv: PrivateData; byId: Map<string, AssetRow>; details: Record<string, AssetDetail> | null;
		hrefFor: (id: string) => string; onedit?: (patch: Patch) => void;
	} = $props();

	let rows = $derived(priv.families.map((f) => {
		const a = f.pick ? byId.get(f.pick) : undefined;
		const names = (ids: string[]) => ids.map((id) => byId.get(id)).filter((x): x is AssetRow => !!x).sort((x, y) => x.name.localeCompare(y.name));
		return {
			f, a,
			options: names([...new Set([...(f.candidates ?? []), ...(f.pick ? [f.pick] : [])])]),
			source: !a ? 'built-in' : f.mine ? 'my pick' : 'catalog pick',
			price: (a && details?.[a.id]?.price) || '',
			license: a ? licenseLabel(a.licenseStatus) : ''
		};
	}));
	let accepted = $derived(rows.filter((r) => r.f.accepted));
	let prices = $derived(accepted.map((r) => simplePrice(r.price)));
	let total = $derived(prices.reduce<number>((n, p) => n + (p ?? 0), 0));
	let unsure = $derived(prices.filter((p) => p === null).length);
	let table = $derived([
		['job', 'pick', 'source', 'price', 'licence', 'accepted', 'test plan'],
		...rows.map((r) => [r.f.title ?? r.f.id, r.a?.name ?? 'none (built-in tools)', r.source, r.price, r.license, r.f.accepted ? 'yes' : '', r.f.plan ?? ''])
	]);
	function reset() {
		if (confirm('Drop every pick and accept tick and go back to the catalog picks?')) onedit?.({ resetPlan: true });
	}
</script>

<div class="bar">
	<span>{rows.filter((r) => r.a).length} of {rows.length} picked · {accepted.length} accepted
		{#if accepted.length} · ≈ ${total.toFixed(2)} for {accepted.length - unsure} with a single price{#if unsure}, {unsure} to check by hand{/if}{/if}</span>
	<button disabled={!details} onclick={() => download('asset-plan.md', toMarkdown(table))}>download markdown</button>
	<button disabled={!details} onclick={() => download('asset-plan.csv', toCsv(table))}>download csv</button>
	<button disabled={!onedit} onclick={reset}>reset to catalog picks</button>
</div>

<table>
	<thead><tr><th>job</th><th>pick</th><th>source</th><th>price</th><th>licence</th><th>accept</th></tr></thead>
	<tbody>
		{#each rows as r (r.f.id)}
			<tr>
				<td class="job">
					{r.f.title}
					{#if r.f.plan}<details><summary>test plan</summary><p>{r.f.plan}</p></details>{/if}
				</td>
				<td>
					<select aria-label="pick for {r.f.title}" value={r.f.pick ?? ''} disabled={!onedit}
						onchange={(e) => onedit?.({ family: r.f.id, pick: e.currentTarget.value || null })}>
						<option value="">none (built-in tools)</option>
						{#each r.options as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
					</select>
					{#if r.a}<a href={hrefFor(r.a.id)} data-sveltekit-noscroll>details</a>{#if r.a.url} · <a href={r.a.url} target="_blank" rel="noopener noreferrer">listing ↗</a>{/if}{/if}
				</td>
				<td data-label="source">{r.source}</td>
				<td data-label="price">{r.price || '—'}</td>
				<td data-label="licence">{r.license || '—'}</td>
				<td data-label="accept"><input type="checkbox" aria-label="accept {r.f.title}" checked={!!r.f.accepted} disabled={!onedit}
					onchange={(e) => onedit?.({ family: r.f.id, accepted: e.currentTarget.checked || undefined })} /></td>
			</tr>
		{/each}
	</tbody>
</table>

<style>
	.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-bottom: 1rem; font-size: 0.8rem; }
	.bar span { flex: 1 1 100%; }
	button, select { font-family: var(--font-ui); font-size: 0.68rem; color: var(--clr-text); background: rgba(var(--ui-rgb), 0.06);
		border: 1px solid var(--glass-border); border-radius: 3px; padding: 0.4rem 0.6rem; cursor: pointer; }
	select { width: 100%; }
	table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 0.8rem; }
	th, td { border-top: 1px solid var(--glass-border); padding: 0.5rem 0.4rem; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
	th { font-family: var(--font-ui); font-size: 0.6rem; font-weight: normal; letter-spacing: 0.08em; text-transform: uppercase; }
	th:nth-child(1) { width: 22%; } th:nth-child(2) { width: 27%; } th:nth-child(3) { width: 11%; } th:nth-child(6) { width: 3.5rem; }
	a { color: var(--clr-text); font-size: 0.7rem; }
	summary { cursor: pointer; font-size: 0.7rem; opacity: 0.6; margin-top: 0.3rem; }
	details p { font-size: 0.75rem; }
	@media (max-width: 700px) {
		thead { display: none; }
		table, tbody, tr, td { display: block; }
		tr { border-top: 1px solid var(--glass-border); padding: 0.6rem 0; }
		td { border: 0; padding: 0.2rem 0; }
		td.job { font-weight: 500; }
		td[data-label]::before { content: attr(data-label) ': '; font-family: var(--font-ui); font-size: 0.6rem; text-transform: uppercase; opacity: 0.55; }
	}
</style>
