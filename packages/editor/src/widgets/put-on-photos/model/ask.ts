import { create } from 'zustand';

/** What the dialog is open for: edits to paste, or an action to play (`action`: the one it opens at, `isNew` when it was just recorded). */
export type PutAsk =
  | { what: 'paste'; ids: readonly string[] }
  | {
      what: 'play';
      ids: readonly string[];
      action?: string;
      isNew?: boolean;
    };

/** What is asked now; null: nothing. */
export const usePutAsk = create<{ ask: PutAsk | null }>()(() => ({
  ask: null,
}));

/** Asks what of which edits goes on these photos, showing what comes of it. */
export function askPaste(ids: readonly string[]) {
  if (ids.length) usePutAsk.setState({ ask: { what: 'paste', ids } });
}

/** Asks which action to play on these photos, showing what comes of it; with none, to change the actions. */
export const askPlay = (
  ids: readonly string[],
  at: { action?: string; isNew?: boolean } = {},
) => usePutAsk.setState({ ask: { what: 'play', ids, ...at } });

export const closePut = () => usePutAsk.setState({ ask: null });
