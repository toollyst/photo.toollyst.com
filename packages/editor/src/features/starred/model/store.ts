import { create } from 'zustand';
import { settings } from '../../../shared/platform';
import { applyStarredToDocument, STARRED_STORAGE_KEY } from './document';

/*
 * Tools and presets the user starred, pinned to the top of their lists. They
 * live in this browser only (localStorage), read after mount so the static
 * HTML never depends on them.
 */

export type StarKind = 'tools' | 'presets';

type Starred = Record<StarKind, string[]>;

type StarredState = Starred & {
  load: () => void;
  toggle: (kind: StarKind, id: string) => void;
};

const ids = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];

function read(): Starred {
  try {
    const parsed = JSON.parse(settings().get(STARRED_STORAGE_KEY) ?? 'null');
    return { tools: ids(parsed?.tools), presets: ids(parsed?.presets) };
  } catch {
    return { tools: [], presets: [] };
  }
}

function write(starred: Starred) {
  try {
    settings().set(STARRED_STORAGE_KEY, JSON.stringify(starred));
  } catch {
    // Storage full or blocked: the stars still work until the page closes.
  }
}

export const useStarredStore = create<StarredState>()((set, get) => ({
  tools: [],
  presets: [],
  load: () => {
    const starred = read();
    applyStarredToDocument(starred.tools);
    set(starred);
  },
  toggle: (kind, id) => {
    const { tools, presets } = get();
    const starred = { tools, presets };
    starred[kind] = starred[kind].includes(id)
      ? starred[kind].filter((item) => item !== id)
      : [...starred[kind], id];
    write(starred);
    applyStarredToDocument(starred.tools);
    set(starred);
  },
}));
