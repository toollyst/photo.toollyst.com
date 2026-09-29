import { create } from 'zustand';

export type HistoryAvailability = 'checking' | 'available' | 'unavailable';
export type HistoryMode = 'off' | 'enabling' | 'on' | 'disabling';

type HistoryState = {
  availability: HistoryAvailability;
  mode: HistoryMode;
  progress: { done: number; total: number };
  dialog: 'enable' | 'disable' | null;
  /** Photos written to browser storage and unchanged since. */
  saved: Record<string, true>;
  /** Bytes this site uses in browser storage, when the browser reports it. */
  usage: number | null;
};

type HistoryActions = {
  openDialog: (dialog: 'enable' | 'disable') => void;
  closeDialog: () => void;
};

export const useHistoryStore = create<HistoryState & HistoryActions>()(
  (set) => ({
    availability: 'checking',
    mode: 'off',
    progress: { done: 0, total: 0 },
    dialog: null,
    saved: {},
    usage: null,
    openDialog: (dialog) => set({ dialog }),
    closeDialog: () => set({ dialog: null }),
  }),
);

export const isHistoryBusy = (mode: HistoryMode) =>
  mode === 'enabling' || mode === 'disabling';
