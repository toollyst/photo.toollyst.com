import { outputOf, usePhotoStore } from '@/src/entities/photo';
import {
  isOpfsAvailable,
  requestPersistentStorage,
} from '@/src/shared/lib/opfs';
import { toast } from '@/src/shared/ui/shadcn/toast';

import {
  deleteSavedPhoto,
  listSavedPhotoIds,
  loadSavedPhotos,
  readHistoryEnabled,
  savePhoto,
  writeHistoryEnabled,
} from '../lib/repository';
import {
  deleteWorkspace,
  loadWorkspace,
  saveWorkspace,
} from '../lib/workspace';
import { setActivePhotoHint, setHistoryHint } from './hint';
import { useHistoryStore } from './store';

/*
 * Keeps browser storage in step with the open photos while history is on.
 * Writes are debounced and skip photos whose steps are still recalculating.
 */

const FLUSH_DELAY_MS = 600;

type SavedMark = {
  updatedAt: number;
  outputUrl: string | null;
  selection: string;
};
const lastSaved = new Map<string, SavedMark>();
/** The workspace (tabs, active photo, order) as last written. */
let lastWorkspace = '';
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;

const history = useHistoryStore.setState;

function outputFor(photoId: string) {
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  return photo?.steps.length ? outputOf(photo, results[photoId]) : null;
}

function markSaved(photoId: string, saved: boolean) {
  history((state) => {
    const next = { ...state.saved };
    if (saved) next[photoId] = true;
    else delete next[photoId];
    return { saved: next };
  });
}

async function refreshUsage() {
  try {
    const estimate = await navigator.storage?.estimate?.();
    history({ usage: estimate?.usage ?? null });
  } catch {
    history({ usage: null });
  }
}

const workspaceNow = () => {
  const { order, tabs, activeId } = usePhotoStore.getState();
  return { order, tabs, activeId };
};

const markFor = (photoId: string): SavedMark | null => {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  return {
    updatedAt: photo.updatedAt,
    outputUrl: outputFor(photoId)?.url ?? null,
    selection: JSON.stringify(photo.selection),
  };
};

async function writeWorkspace() {
  const workspace = workspaceNow();
  await saveWorkspace(workspace);
  lastWorkspace = JSON.stringify(workspace);
  setActivePhotoHint(workspace.activeId !== null);
}

function scheduleFlush() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => void flush(), FLUSH_DELAY_MS);
}

async function flush() {
  if (flushing) return scheduleFlush();
  if (useHistoryStore.getState().mode !== 'on') return;
  flushing = true;
  let waiting = false;
  try {
    const { photos, computing } = usePhotoStore.getState();
    for (const id of [...lastSaved.keys()]) {
      if (photos[id]) continue;
      await deleteSavedPhoto(id);
      lastSaved.delete(id);
      markSaved(id, false);
    }
    for (const photo of Object.values(photos)) {
      if (computing[photo.id]) {
        waiting = true;
        continue;
      }
      const output = outputFor(photo.id);
      const previous = lastSaved.get(photo.id);
      const mark = markFor(photo.id);
      if (!mark) continue;
      if (
        previous?.updatedAt === mark.updatedAt &&
        previous.outputUrl === mark.outputUrl &&
        previous.selection === mark.selection
      ) {
        continue;
      }
      markSaved(photo.id, false);
      // Only new edits take long enough to be worth showing; a changed
      // selection, like tab changes, saves quietly.
      const quiet =
        previous?.updatedAt === mark.updatedAt &&
        previous.outputUrl === mark.outputUrl;
      if (!quiet) history({ saveState: 'saving' });
      await savePhoto(photo, output, { withSource: !previous });
      lastSaved.set(photo.id, mark);
      markSaved(photo.id, true);
    }
    if (JSON.stringify(workspaceNow()) !== lastWorkspace)
      await writeWorkspace();
    void refreshUsage();
    history({ saveState: 'saved' });
  } catch {
    history({ saveState: 'error' });
    toast.add({
      type: 'error',
      title: 'Couldn’t save to this browser',
      description:
        'The browser may be out of space. Your photos are still open.',
    });
  } finally {
    flushing = false;
  }
  if (waiting) scheduleFlush();
}

export async function enableHistory() {
  const photos = Object.values(usePhotoStore.getState().photos);
  history({ mode: 'enabling', progress: { done: 0, total: photos.length } });
  try {
    await requestPersistentStorage();
    for (const [index, photo] of photos.entries()) {
      const output = outputFor(photo.id);
      await savePhoto(photo, output, { withSource: true });
      const mark = markFor(photo.id);
      if (mark) lastSaved.set(photo.id, mark);
      markSaved(photo.id, true);
      history({ progress: { done: index + 1, total: photos.length } });
    }
    await writeWorkspace();
    await writeHistoryEnabled(true);
    history({ mode: 'on', dialog: null, saveState: 'saved' });
    setHistoryHint('on');
    void refreshUsage();
    toast.add({
      type: 'success',
      title: 'History is on',
      description:
        photos.length === 1
          ? '1 photo is saved in this browser.'
          : `${photos.length} photos are saved in this browser.`,
    });
    scheduleFlush();
  } catch {
    history({ mode: 'off', dialog: null });
    setHistoryHint('off');
    toast.add({
      type: 'error',
      title: 'Couldn’t turn on history',
      description:
        'This browser refused to store files. Your photos stay in memory.',
    });
  }
}

export async function disableHistory() {
  const ids = [
    ...new Set([...lastSaved.keys(), ...(await listSavedPhotoIds())]),
  ];
  history({ mode: 'disabling', progress: { done: 0, total: ids.length } });
  for (const [index, id] of ids.entries()) {
    await deleteSavedPhoto(id);
    lastSaved.delete(id);
    history({ progress: { done: index + 1, total: ids.length } });
  }
  await deleteWorkspace();
  await writeHistoryEnabled(false);
  history({ mode: 'off', dialog: null, saved: {} });
  lastWorkspace = '';
  setHistoryHint('off');
  setActivePhotoHint(false);
  void refreshUsage();
  toast.add({
    type: 'success',
    title: 'History is off',
    description: 'Saved photos were deleted from this browser.',
  });
}

/** Reopens the saved tabs and active photo, and restores the Photos order. */
async function restoreWorkspace() {
  // A workspace that can't be read only costs the open tabs, not the photos.
  const saved = await loadWorkspace().catch(() => null);
  const store = usePhotoStore.getState();
  if (saved) {
    const known = (id: string) => id in store.photos;
    const order = saved.order.filter(known);
    usePhotoStore.setState({
      order: [...order, ...store.order.filter((id) => !order.includes(id))],
    });
    for (const id of saved.tabs.filter(known)) store.openPhoto(id);
    if (saved.activeId && known(saved.activeId))
      store.openPhoto(saved.activeId);
    else store.showStart();
  }
  lastWorkspace = JSON.stringify(workspaceNow());
}

/** Checks support, restores saved photos when history is on, then keeps saving. */
export function startHistorySync(): () => void {
  let cancelled = false;
  void (async () => {
    const available = await isOpfsAvailable();
    if (cancelled) return;
    history({ availability: available ? 'available' : 'unavailable' });
    if (!available) return setHistoryHint('unavailable');
    if (!(await readHistoryEnabled())) return setHistoryHint('off');
    const photos = await loadSavedPhotos();
    if (cancelled) return;
    for (const photo of photos) {
      lastSaved.set(photo.id, {
        updatedAt: photo.updatedAt,
        outputUrl: photo.savedOutput?.url ?? null,
        selection: JSON.stringify(photo.selection),
      });
    }
    const store = usePhotoStore.getState();
    store.addPhotos(photos, { open: false });
    await restoreWorkspace();
    history({
      mode: 'on',
      saved: Object.fromEntries(
        photos.map((photo) => [photo.id, true as const]),
      ),
    });
    setHistoryHint('on');
    void refreshUsage();
  })();

  const unsubscribe = usePhotoStore.subscribe((state, previous) => {
    if (useHistoryStore.getState().mode !== 'on') return;
    if (
      state.photos !== previous.photos ||
      state.results !== previous.results ||
      state.computing !== previous.computing ||
      state.tabs !== previous.tabs ||
      state.activeId !== previous.activeId ||
      state.order !== previous.order
    ) {
      scheduleFlush();
    }
  });

  return () => {
    cancelled = true;
    unsubscribe();
  };
}
