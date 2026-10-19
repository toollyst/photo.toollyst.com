import type { AutoSync } from '@photo/doc';
import { create } from 'zustand';

/*
 * Lightroom's Auto Sync, off until it is turned on: while it is, each
 * change committed to the photo `from` is carried onto the others (the
 * store, as it commits; doc's `carriedChanges`). For this visit only: the
 * photos it names are the ones open now. No screen offers it yet.
 */

export const useAutoSync = create<{ sync: AutoSync | null }>(() => ({
  sync: null,
}));

/** Turns Auto Sync on as given, or off (null). */
export function setAutoSync(sync: AutoSync | null) {
  useAutoSync.setState({ sync: sync && structuredClone(sync) });
}

/** Auto Sync as it is now: null when off. */
export const autoSync = (): AutoSync | null => useAutoSync.getState().sync;
