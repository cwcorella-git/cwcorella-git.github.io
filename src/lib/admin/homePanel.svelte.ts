// Admin switch: hide the home page's text panel (and its "+ home" pill) in this browser.
// Per browser, like the glass sliders; visitors always see the panel.
const KEY = 'cwc-home-hidden';
export const homePanel = $state({
	hidden: typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1'
});
export function setHomeHidden(v: boolean): void {
	homePanel.hidden = v;
	try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* private window */ }
}
