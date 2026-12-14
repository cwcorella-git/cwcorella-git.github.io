const HOLD_MS = 700;
const SLOP_PX = 12;

/**
 * Press and hold, fired on release: opening a dialog while the finger is still
 * down would hand the release to the dialog's backdrop. The click that follows
 * a hold is swallowed, so a link inside the element is not followed.
 */
export function longPress(node: HTMLElement, onhold: () => void) {
	let start: { x: number; y: number; t: number } | null = null;
	let swallow = false;
	const down = (e: PointerEvent) => {
		swallow = false;
		start = { x: e.clientX, y: e.clientY, t: e.timeStamp };
	};
	const move = (e: PointerEvent) => {
		if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > SLOP_PX) start = null;
	};
	const up = (e: PointerEvent) => {
		if (start && e.timeStamp - start.t >= HOLD_MS) {
			swallow = true;
			// after the release's own click, which would otherwise land on the new backdrop
			setTimeout(onhold, 50);
		}
		start = null;
	};
	const cancel = () => (start = null);
	const click = (e: MouseEvent) => {
		if (swallow) e.preventDefault();
		swallow = false;
	};
	const menu = (e: Event) => e.preventDefault();
	const events = [
		['pointerdown', down],
		['pointermove', move],
		['pointerup', up],
		['pointercancel', cancel],
		['click', click],
		['contextmenu', menu]
	] as [string, EventListener][];
	for (const [n, f] of events) node.addEventListener(n, f);
	return {
		destroy() {
			for (const [n, f] of events) node.removeEventListener(n, f);
		}
	};
}
