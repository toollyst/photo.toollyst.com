import { toast } from '@photo/ui/components/toast';
import { outputOf, type Photo, usePhotoStore } from '../../../entities/photo';
import { deviceTitle, hostWords } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import { onWindowResume } from '../../../shared/lib/window-resume';
import { modelsUsage } from '../../../shared/models';
import { files } from '../../../shared/platform';
import {
  deleteSavedPhoto,
  listSavedPhotoIds,
  listSavedVersions,
  loadSavedPhoto,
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
import { isHistoryBusy, useHistoryStore } from './store';

/*
 * Keeps browser storage in step with the open photos while history is on.
 * Writes are debounced and skip photos whose steps are still recalculating.
 *
 * Every tab of the site shares that storage. When a tab comes back to the
 * front it catches up with what other tabs did meanwhile: history turned on
 * or off, and photos added, edited or removed.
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
/** Held while writing or catching up, so the two never overlap. */
let flushing = false;
/** Set once saved photos are restored; there's nothing to catch up on before. */
let ready = false;

const history = useHistoryStore.setState;

function outputFor(photoId: string) {
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  return photo?.steps.length ? outputOf(photo, results[photoId]) : null;
}

async function refreshUsage() {
  try {
    // The same files keep the downloaded models; history counts only its own.
    const used = await files().usage();
    history({
      usage: used === null ? null : Math.max(0, used - (await modelsUsage())),
    });
  } catch {
    history({ usage: null });
  }
}

const workspaceNow = () => {
  const { order, tabs, activeId } = usePhotoStore.getState();
  return { order, tabs, activeId };
};

const savedMark = (photo: Photo): SavedMark => ({
  updatedAt: photo.updatedAt,
  outputUrl: photo.savedOutput?.url ?? null,
  selection: JSON.stringify(photo.selection),
});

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
    // Another tab may have turned history off and deleted everything.
    if (!(await readHistoryEnabled())) {
      adoptHistoryOff();
      return;
    }
    const { photos, computing } = usePhotoStore.getState();
    for (const id of [...lastSaved.keys()]) {
      if (photos[id]) continue;
      await deleteSavedPhoto(id);
      lastSaved.delete(id);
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
      // Only new edits take long enough to be worth showing; a changed
      // selection, like tab changes, saves quietly.
      const quiet =
        previous?.updatedAt === mark.updatedAt &&
        previous.outputUrl === mark.outputUrl;
      if (!quiet) history({ saveState: 'saving' });
      await savePhoto(photo, output, { withSource: !previous });
      lastSaved.set(photo.id, mark);
    }
    if (JSON.stringify(workspaceNow()) !== lastWorkspace)
      await writeWorkspace();
    void refreshUsage();
    history({ saveState: 'saved' });
  } catch {
    // Tell once; the status bar keeps showing it until a save works.
    if (useHistoryStore.getState().saveState !== 'error') {
      toast.add({
        type: 'error',
        title: translate('Couldn’t save to {device}', {
          device: translate(hostWords().device),
        }),
        description: translate(
          '{device} may be out of space. Your photos are still open. Select “Couldn’t save” in the status bar to try again.',
          { device: translate(deviceTitle()) },
        ),
      });
    }
    history({ saveState: 'error' });
  } finally {
    flushing = false;
  }
  if (waiting) scheduleFlush();
}

/** Tries again right away after a failed save. */
export function retrySave() {
  if (flushTimer) clearTimeout(flushTimer);
  void flush();
}

export async function enableHistory() {
  const photos = Object.values(usePhotoStore.getState().photos);
  history({ mode: 'enabling', progress: { done: 0, total: photos.length } });
  try {
    await files().persist();
    for (const [index, photo] of photos.entries()) {
      const output = outputFor(photo.id);
      await savePhoto(photo, output, { withSource: true });
      const mark = markFor(photo.id);
      if (mark) lastSaved.set(photo.id, mark);
      history({ progress: { done: index + 1, total: photos.length } });
    }
    await writeWorkspace();
    await writeHistoryEnabled(true);
    history({ mode: 'on', dialog: null, saveState: 'saved' });
    setHistoryHint('on');
    void refreshUsage();
    toast.add({
      type: 'success',
      title: translate('History is on'),
      description:
        photos.length === 1
          ? translate('1 photo is saved in {device}.', {
              device: translate(hostWords().device),
            })
          : translate('{count} photos are saved in {device}.', {
              count: photos.length,
              device: translate(hostWords().device),
            }),
    });
    scheduleFlush();
  } catch {
    history({ mode: 'off', dialog: null });
    setHistoryHint('off');
    toast.add({
      type: 'error',
      title: translate('Couldn’t turn on history'),
      description: translate(
        '{device} refused to store files. Your photos stay in memory.',
        { device: translate(deviceTitle()) },
      ),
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
  history({ mode: 'off', dialog: null });
  lastWorkspace = '';
  setHistoryHint('off');
  setActivePhotoHint(false);
  void refreshUsage();
  toast.add({
    type: 'success',
    title: translate('History is off'),
    description: translate('Saved photos were deleted from {device}.', {
      device: translate(hostWords().device),
    }),
  });
}

/** Another tab turned history off: stop saving, but keep the photos open here. */
function adoptHistoryOff() {
  lastSaved.clear();
  lastWorkspace = '';
  history({ mode: 'off', saveState: 'saved' });
  setHistoryHint('off');
  void refreshUsage();
  toast.add({
    type: 'info',
    title: translate('History was turned off in another tab'),
    description: translate('Photos open here stay until you close {window}.', {
      window: translate(hostWords().window),
    }),
  });
}

/** Another tab turned history on: photos open here are saved too. */
function adoptHistoryOn() {
  history({ mode: 'on' });
  setHistoryHint('on');
  toast.add({
    type: 'info',
    title: translate('History was turned on in another tab'),
    description: translate('Photos open here are saved in {device} too.', {
      device: translate(hostWords().device),
    }),
  });
}

/** Swaps in the version another tab saved, keeping its tab and place. */
function replacePhoto(fresh: Photo) {
  const store = usePhotoStore.getState();
  const { tabs, order, activeId } = store;
  store.removePhoto(fresh.id);
  store.addPhotos([fresh], { open: false });
  usePhotoStore.setState({ tabs, order, activeId });
  if (activeId === fresh.id) store.openPhoto(fresh.id);
}

/** Brings in photos that other tabs added, edited or removed. */
async function pullSavedPhotos() {
  const versions = await listSavedVersions();
  const photoNow = (id: string) => usePhotoStore.getState().photos[id];

  for (const [id, mark] of [...lastSaved]) {
    if (versions.has(id)) continue;
    lastSaved.delete(id);
    // Removed elsewhere. If it changed here since, it's saved again instead.
    if (photoNow(id)?.updatedAt === mark.updatedAt)
      usePhotoStore.getState().removePhoto(id);
  }

  const added: Photo[] = [];
  for (const [id, updatedAt] of versions) {
    const mark = lastSaved.get(id);
    const photo = photoNow(id);
    // Removed here and about to be deleted, or unchanged elsewhere.
    if (!mark !== !photo || mark?.updatedAt === updatedAt) continue;
    // Edited here too: this tab's version wins when it saves.
    if (photo && photo.updatedAt !== mark?.updatedAt) continue;
    const fresh = await loadSavedPhoto(id);
    if (!fresh) continue;
    lastSaved.set(id, savedMark(fresh));
    if (photo) replacePhoto(fresh);
    else added.push(fresh);
  }
  if (added.length) usePhotoStore.getState().addPhotos(added, { open: false });
}

/** Runs when this tab comes back to the front. */
async function catchUp() {
  const { availability, mode } = useHistoryStore.getState();
  if (!ready || availability !== 'available' || isHistoryBusy(mode)) return;
  if (flushing) {
    setTimeout(() => void catchUp(), 200);
    return;
  }
  flushing = true;
  try {
    const enabled = await readHistoryEnabled();
    if (!enabled) {
      if (useHistoryStore.getState().mode === 'on') adoptHistoryOff();
      return;
    }
    if (useHistoryStore.getState().mode === 'off') adoptHistoryOn();
    await pullSavedPhotos();
    // This tab is in front now, so its workspace is the one to come back to.
    await writeWorkspace();
    void refreshUsage();
  } catch {
    // Catching up is best effort; the next save or resume tries again.
  } finally {
    flushing = false;
  }
  scheduleFlush();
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
    const available = await files().available();
    if (cancelled) return;
    history({ availability: available ? 'available' : 'unavailable' });
    if (!available) return setHistoryHint('unavailable');
    if (!(await readHistoryEnabled())) {
      ready = true;
      return setHistoryHint('off');
    }
    const photos = await loadSavedPhotos();
    if (cancelled) return;
    for (const photo of photos) lastSaved.set(photo.id, savedMark(photo));
    const store = usePhotoStore.getState();
    store.addPhotos(photos, { open: false });
    await restoreWorkspace();
    history({ mode: 'on' });
    setHistoryHint('on');
    ready = true;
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

  const stopResume = onWindowResume(() => void catchUp());

  return () => {
    cancelled = true;
    unsubscribe();
    stopResume();
  };
}
