import { create } from 'zustand';

export type HistoryAvailability = 'checking' | 'available' | 'unavailable';
export type HistoryMode = 'off' | 'enabling' | 'on' | 'disabling';

type HistoryState = {
  availability: HistoryAvailability;
  mode: HistoryMode;
  progress: { done: number; total: number };
  dialog: 'enable' | 'disable' | null;
  /** Kept after closing so the dialog keeps its content while it animates out. */
  lastDialog: 'enable' | 'disable';
  /** Photos written to browser storage and unchanged since. */
  saved: Record<string, true>;
  /** Bytes this site uses in browser storage, when the browser reports it. */
  usage: number | null;
  /** Whether the latest changes have reached browser storage. */
  saveState: 'saved' | 'saving' | 'error';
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
    lastDialog: 'enable',
    saved: {},
    usage: null,
    saveState: 'saved',
    openDialog: (dialog) => set({ dialog, lastDialog: dialog }),
    closeDialog: () => set({ dialog: null }),
  }),
);

export const isHistoryBusy = (mode: HistoryMode) =>
  mode === 'enabling' || mode === 'disabling';
