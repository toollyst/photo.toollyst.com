import { create } from 'zustand';

/** The photos the edits' dialog is open for; null: it is closed. */
export const usePasteAsk = create<{ ids: readonly string[] | null }>()(() => ({
  ids: null,
}));

/** Asks what of which edits goes on these photos, showing what comes of it. */
export function askPaste(ids: readonly string[]) {
  if (ids.length) usePasteAsk.setState({ ids });
}

export const closePaste = () => usePasteAsk.setState({ ids: null });
