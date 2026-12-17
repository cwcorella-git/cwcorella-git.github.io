// Reactive working copy of the nav config. Loads the committed defaults, lets the
// admin stage show/hide + audience edits, and publish.svelte.ts commits them to nav.json via
// the GitHub API (→ commit → GitHub Actions redeploy → every visitor's build).
//
// No localStorage draft (unlike books/journals): nav edits are infrequent and the
// publish is explicit, so staged-but-unpublished changes live in memory only.
import navStatic from '$lib/content/nav.json';
import { audienceEditable, shownEditable, moveItem, type NavAudience, type NavItem } from '$lib/nav/navLogic';

const DEFAULTS = navStatic as NavItem[];

const clone = (items: NavItem[]): NavItem[] => items.map((i) => ({ ...i }));

let _items = $state<NavItem[]>(clone(DEFAULTS));
let _dirty = $state(false);
let _published = $state<NavItem[]>(clone(DEFAULTS));

export const navState = {
	get items() {
		return _items;
	},
	get dirty() {
		return _dirty;
	},
	/** Tabs that publishing would newly show to visitors. */
	get goingPublic() {
		return _items.filter((i) => {
			const was = _published.find((p) => p.id === i.id);
			const visible = (x: NavItem) => x.shown && x.audience === 'public';
			return visible(i) && !(was && visible(was));
		});
	},

	toggleShown(id: string) {
		const item = _items.find((i) => i.id === id);
		if (!item || !shownEditable(item)) return;
		item.shown = !item.shown;
		_dirty = true;
	},

	/** Set an item's audience. Returns false (a no-op) when the item can't be edited.
	 *  Caller is responsible for the private→public confirmation before invoking. */
	setAudience(id: string, audience: NavAudience): boolean {
		const item = _items.find((i) => i.id === id);
		if (!item || !audienceEditable(item)) return false;
		item.audience = audience;
		_dirty = true;
		return true;
	},

	move(id: string, dir: 'up' | 'down') {
		const next = moveItem(_items, id, dir);
		if (next !== _items) {
			_items = next;
			_dirty = true;
		}
	},

	reset() {
		_items = clone(_published);
		_dirty = false;
	},

	/** The working copy, as src/lib/content/nav.json. */
	json() {
		return JSON.stringify(_items, null, '\t') + '\n';
	},

	markPublished() {
		_published = clone(_items);
		_dirty = false;
	}
};
