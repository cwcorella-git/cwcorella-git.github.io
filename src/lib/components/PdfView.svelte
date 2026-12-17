<script lang="ts">
	// Draws a PDF to canvases: phone browsers do not show a PDF inside a page. View only.
	let { blob }: { blob: Blob } = $props();
	let host: HTMLDivElement;
	let message = $state('opening…');

	$effect(() => {
		const data = blob;
		let stopped = false;
		let destroy: (() => void) | undefined;
		(async () => {
			// The legacy build runs on older phone browsers too.
			const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
			const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs?url');
			pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
			const task = pdfjs.getDocument({ data: new Uint8Array(await data.arrayBuffer()) });
			destroy = () => void task.destroy();
			const doc = await task.promise;
			if (stopped) return;
			host.replaceChildren();
			for (let n = 1; n <= doc.numPages && !stopped; n++) {
				message = n < doc.numPages ? `page ${n} of ${doc.numPages}…` : '';
				const page = await doc.getPage(n);
				const fit = Math.max(host.clientWidth, 320) / page.getViewport({ scale: 1 }).width;
				// Twice the width on screen, so pinch zoom stays readable.
				const viewport = page.getViewport({ scale: fit * Math.min(window.devicePixelRatio || 1, 2) });
				const canvas = document.createElement('canvas');
				canvas.width = viewport.width;
				canvas.height = viewport.height;
				host.append(canvas);
				await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
			}
			message = '';
		})().catch(() => {
			if (!stopped) message = 'This PDF could not be drawn. Save it instead.';
		});
		return () => {
			stopped = true;
			destroy?.();
		};
	});
</script>

{#if message}<p class="msg">{message}</p>{/if}
<div class="pages" bind:this={host}></div>

<style>
	.pages :global(canvas) { display: block; width: 100%; height: auto; margin-bottom: 0.75rem; background: #fff; }
	.msg { font-family: var(--font-ui); font-size: 0.7rem; color: #fff; text-align: center; }
</style>
