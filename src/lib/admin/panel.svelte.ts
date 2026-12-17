/** The one admin panel: whether it is open, and on which tab. */
export type AdminTab = 'look' | 'nav' | 'keys';
export const adminPanel = $state<{ open: boolean; tab: AdminTab }>({ open: false, tab: 'look' });
