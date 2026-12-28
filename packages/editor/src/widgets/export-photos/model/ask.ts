import { create } from 'zustand';

/** The photos the dialog is open for; null: it isn't. */
export const useExportAsk = create<{ ids: readonly string[] | null }>()(() => ({
  ids: null,
}));

/** Asks how these photos are exported, showing what comes of it. */
export function askExport(ids: readonly string[]) {
  if (ids.length) useExportAsk.setState({ ids });
}

export const closeExport = () => useExportAsk.setState({ ids: null });
