import { create } from 'zustand';

import type { KindId } from './page-kinds';

/** What the pages dialog is open for: the photos, and what is to be made when that is said; null: it isn't. */
export const usePagesAsk = create<{
  asked: { ids: readonly string[]; kind?: KindId } | null;
}>()(() => ({ asked: null }));

/** Asks what these photos are made into: a print, a book, a slideshow, a gallery, before and after. */
export function askPages(ids: readonly string[], kind?: KindId) {
  if (ids.length) usePagesAsk.setState({ asked: { ids, kind } });
}

export const closePages = () => usePagesAsk.setState({ asked: null });
