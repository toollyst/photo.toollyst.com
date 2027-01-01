import type { SaveFolder } from '@photo/platform';

import { settings } from '../../../shared/platform';
import type { Existing } from './export';

/*
 * How the last export went out, for the next: which presets were on, the
 * folder, and what was done with files that were there already.
 */

const KEY = 'toollyst:export-how';

export type KeptHow = {
  on: string[];
  /** The folder it went in; null: the downloads. */
  folder: SaveFolder | null;
  existing: Existing;
  /** The folder was to be kept up with. */
  keepUp: boolean;
};

const NONE: KeptHow = {
  on: [],
  folder: null,
  existing: 'rename',
  keepUp: false,
};

export function keptHow(): KeptHow {
  try {
    const kept = JSON.parse(settings().get(KEY) ?? 'null');
    if (!kept || typeof kept !== 'object') return NONE;
    return {
      on: Array.isArray(kept.on)
        ? kept.on.filter((each: unknown) => typeof each === 'string')
        : [],
      folder:
        typeof kept.folder?.id === 'string' &&
        typeof kept.folder.name === 'string'
          ? { id: kept.folder.id, name: kept.folder.name }
          : null,
      existing: ['replace', 'skip'].includes(kept.existing)
        ? kept.existing
        : 'rename',
      keepUp: kept.keepUp === true,
    };
  } catch {
    return NONE;
  }
}

export function keepHow(how: KeptHow) {
  try {
    settings().set(KEY, JSON.stringify(how));
  } catch {
    // Asked again next time.
  }
}
