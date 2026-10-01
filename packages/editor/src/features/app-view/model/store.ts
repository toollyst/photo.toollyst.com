import { create } from 'zustand';
import { hostViews } from '../../../shared/host';
import { settings } from '../../../shared/platform';
import {
  type AppView,
  applyViewToDocument,
  VIEW_STORAGE_KEY,
} from './document';

type AppViewState = {
  /** Quick until the saved view is read after mount, like the static HTML. */
  view: AppView;
  load: () => void;
  setView: (view: AppView) => void;
};

function read(): AppView {
  const offered = hostViews();
  if (offered.length === 1) return offered[0];
  try {
    return settings().get(VIEW_STORAGE_KEY) === 'pro' ? 'pro' : 'quick';
  } catch {
    return 'quick';
  }
}

export const useAppViewStore = create<AppViewState>()((set) => ({
  view: 'quick',
  load: () => set({ view: read() }),
  setView: (view) => {
    // A host with one view (the desktop app: Pro) never switches.
    if (!hostViews().includes(view)) return;
    try {
      settings().set(VIEW_STORAGE_KEY, view);
    } catch {
      // Storage blocked: the view still switches until the page closes.
    }
    applyViewToDocument(view);
    set({ view });
  },
}));
