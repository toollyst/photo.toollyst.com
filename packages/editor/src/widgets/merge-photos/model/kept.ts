import { type MergeSettings, normalizeMerge } from '@photo/doc';

import { settings } from '../../../shared/platform';

/** How photos were last merged, for the next; kept on this device. */
const KEY = 'toollyst:merge-last';

export function lastMerge(): MergeSettings {
  try {
    // How one was straightened is that one's.
    return {
      ...normalizeMerge(JSON.parse(settings().get(KEY) ?? 'null')),
      turn: 0,
    };
  } catch {
    return normalizeMerge(null);
  }
}

export function keepMerge(made: MergeSettings) {
  try {
    settings().set(KEY, JSON.stringify(made));
  } catch {
    // Asked again next time.
  }
}
