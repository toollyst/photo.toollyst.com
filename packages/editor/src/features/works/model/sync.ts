import { savedDocument, stepAssets } from '@photo/engine-director';
import { toast } from '@photo/ui/components/toast';

import {
  assetBlob,
  assetOrigin,
  isProjectFile,
  outputOf,
  type Photo,
  type PhotoOrigin,
  photoOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import {
  type AssetLink,
  putWork,
  readWorkRecordOf,
  WORK_VERSION,
  type WorkRecord,
  type WorkSource,
  workAssets,
  workRefs,
  worksKept,
  workThumbnail,
  writeWork,
} from '../../../entities/work';
import { deviceTitle } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import type { ImageAsset } from '../../../shared/lib/image';
import { photoSources } from '../../../shared/platform';
import { forgetUnusedRefs } from './refs';
import { clearWorkSaving, setWorkSaving, useWorkSaving } from './save-state';

/*
 * Keeps each open photo's work saved as it changes (docs/release-plan.md
 * §5a): its document, where its photo is and the files its layers read
 * (never copies of them), the assets no file has, and a thumbnail of the
 * result. Writes wait until edits
 * pause and the result is computed; a photo that closes is saved once more
 * as it was.
 */

const FLUSH_DELAY_MS = 600;

/** What a work was last written from. */
type Written = {
  record: WorkRecord;
  updatedAt: number;
  name: string;
  selection: string;
  /** The picture its thumbnail was made from. */
  thumbOf: Blob | null;
};

/** A photo that closed, kept to be saved once more as it was. */
type Closed = {
  photo: Photo;
  output: ImageAsset;
  origin: PhotoOrigin | null;
};

const written = new Map<string, Written>();
const dirty = new Set<string>();
const closed = new Map<string, Closed>();
/** Pixels a layer draws, kept from when they first appeared until written. */
const pendingAssets = new Map<string, Blob>();
/** Works being forgotten: never saved again. */
const forgotten = new Set<string>();
/** The agent whose edits came last on a photo, by photo id. */
const editors = new Map<string, string>();

let timer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;
let toldError = false;

/** The device's reference to each of the person's files, asked once per file. */
const refs = new WeakMap<File, Promise<string | null>>();

const rememberFile = (file: File) => {
  let ref = refs.get(file);
  if (!ref) {
    ref = photoSources()
      .remember(file)
      .catch(() => null);
    refs.set(file, ref);
  }
  return ref;
};

/** Where an asset's pixels are found again; null when no file of the person's has them. */
async function linkOf(id: string): Promise<AssetLink | null> {
  const origin = assetOrigin(id);
  if (!origin) return null;
  if (origin.ref === undefined) origin.ref = await rememberFile(origin.file);
  if (!origin.ref) return null;
  const { file } = origin;
  return {
    ref: origin.ref,
    name: file.name,
    type: file.type,
    size: file.size,
    modified: file.lastModified || null,
    part: origin.part,
  };
}

/** A sample's photo as it opened, never written: Recent keeps it once edited. */
const isUntouchedSample = (photo: Photo, origin: PhotoOrigin | null) =>
  origin?.kind === 'sample' &&
  origin.asOpened === photo.updatedAt &&
  !written.has(photo.id);

function schedule(delay = FLUSH_DELAY_MS) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(), delay);
}

/** Keeps the pixels a photo's layers draw, before closing can let them go. */
function captureAssets(photo: Photo) {
  const kept = written.get(photo.id)?.record.assets ?? [];
  for (const id of stepAssets(photo.steps)) {
    if (kept.includes(id) || pendingAssets.has(id)) continue;
    const blob = assetBlob(id);
    if (blob) pendingAssets.set(id, blob);
  }
}

/** Where the work's photo is, from where the open photo came from. */
async function sourceOf(
  photo: Photo,
  origin: PhotoOrigin | null,
  before: WorkRecord | null,
): Promise<WorkSource> {
  if (origin?.kind === 'canvas') {
    return { kind: 'canvas', background: origin.background };
  }
  if (origin?.kind === 'sample') return { kind: 'sample', id: origin.id };
  if (origin?.kind === 'file') {
    if (origin.ref === undefined) {
      // Asked once per photo; the same object answers next time.
      origin.ref = await rememberFile(origin.file);
    }
    const { file } = origin;
    return {
      kind: 'file',
      ref: origin.ref,
      name: file.name || photo.name,
      type: file.type,
      size: file.size,
      modified: file.lastModified || null,
      ...(isProjectFile(file) ? { project: true } : {}),
    };
  }
  // Nobody said: as before, or picked again.
  return (
    before?.source ?? {
      kind: 'file',
      ref: null,
      name: photo.name,
      type: photo.source.type,
      size: null,
      modified: null,
    }
  );
}

async function saveWork(
  photo: Photo,
  output: ImageAsset,
  origin: PhotoOrigin | null,
) {
  const last =
    written.get(photo.id) ??
    (await readWorkRecordOf(photo.id).then((record) =>
      record
        ? {
            record,
            updatedAt: record.updatedAt,
            name: record.name,
            selection: '',
            thumbOf: null,
          }
        : undefined,
    ));
  const before = last?.record ?? null;
  const source = await sourceOf(photo, origin, before);

  let thumb: Awaited<ReturnType<typeof workThumbnail>> | null = null;
  if (last?.thumbOf !== output.blob || !before?.thumb) {
    thumb = await workThumbnail(output.blob, output).catch(() => null);
  }

  const kept = before?.assets ?? [];
  const drawn = stepAssets(photo.steps);
  const links = new Map<string, AssetLink | null>();
  for (const id of new Set(drawn)) links.set(id, await linkOf(id));
  const blobOf = (id: string) => pendingAssets.get(id) ?? assetBlob(id);
  const { assets: used, linked } = workAssets({
    used: drawn,
    linkOf: (id) => links.get(id) ?? null,
    has: (id) => blobOf(id) !== null,
    before,
  });
  const assets = new Map<string, Blob>();
  for (const id of used) {
    const blob = blobOf(id);
    if (blob && !kept.includes(id)) assets.set(id, blob);
  }

  const selection = JSON.stringify(photo.selection);
  const documentChanged =
    !last ||
    last.updatedAt !== photo.updatedAt ||
    last.selection !== selection ||
    !written.has(photo.id);
  const record: WorkRecord = {
    version: WORK_VERSION,
    id: photo.id,
    name: photo.name,
    createdAt: before?.createdAt ?? photo.createdAt,
    updatedAt: photo.updatedAt,
    width: photo.source.width,
    height: photo.source.height,
    source,
    editedBy: editors.get(photo.id) ?? before?.editedBy ?? null,
    thumb: thumb
      ? { type: thumb.blob.type, width: thumb.width, height: thumb.height }
      : (before?.thumb ?? null),
    assets: used,
    linked,
  };
  await writeWork({
    record,
    document: documentChanged ? savedDocument(photo) : undefined,
    thumb: thumb?.blob,
    assets,
    kept,
  });
  // Written, or read from its file from now on: nothing more to hold.
  for (const id of [...assets.keys(), ...Object.keys(linked)]) {
    pendingAssets.delete(id);
  }
  // The photo picked anew, a picture gone: what nothing refers to any more.
  if (before) {
    const now = new Set(workRefs(record));
    void forgetUnusedRefs(workRefs(before).filter((ref) => !now.has(ref)));
  }
  written.set(photo.id, {
    record,
    updatedAt: photo.updatedAt,
    name: photo.name,
    selection,
    thumbOf: thumb ? output.blob : (last?.thumbOf ?? null),
  });
  putWork(record, thumb?.blob);
}

async function flush() {
  if (flushing) return schedule();
  flushing = true;
  let waiting = false;
  try {
    for (const id of [...dirty]) {
      if (forgotten.has(id)) {
        dirty.delete(id);
        closed.delete(id);
        continue;
      }
      const { photos, results, computing } = usePhotoStore.getState();
      const gone = closed.get(id);
      const photo = gone?.photo ?? photos[id];
      if (!photo) {
        dirty.delete(id);
        continue;
      }
      // A sample nobody edited is still just the sample: nothing to keep.
      if (isUntouchedSample(photo, gone ? gone.origin : photoOrigin(id))) {
        dirty.delete(id);
        closed.delete(id);
        continue;
      }
      // The result comes first: the thumbnail shows it.
      if (!gone && computing[id]) {
        waiting = true;
        continue;
      }
      dirty.delete(id);
      if (!gone) setWorkSaving(id, 'saving');
      try {
        await saveWork(
          photo,
          gone?.output ?? outputOf(photo, results[id]),
          gone ? gone.origin : photoOrigin(id),
        );
        if (gone) {
          closed.delete(id);
          clearWorkSaving(id);
        } else {
          setWorkSaving(id, 'saved');
        }
        toldError = false;
      } catch {
        if (!gone) setWorkSaving(id, 'error');
        if (!toldError) {
          toldError = true;
          toast.add({
            type: 'error',
            title: translate('Couldn’t save your work'),
            description: translate(
              '{device} may be out of space. Your photo is still open.',
              { device: translate(deviceTitle()) },
            ),
          });
        }
      }
    }
  } finally {
    flushing = false;
  }
  if (waiting) schedule();
}

/**
 * Starts keeping the open photos' works while works are kept (the
 * setting). Returns how to stop.
 */
export function startWorkSync(): () => void {
  const stop = usePhotoStore.subscribe((state, prev) => {
    if (!worksKept()) return;
    let changed = false;
    for (const photo of Object.values(state.photos)) {
      const before = prev.photos[photo.id];
      if (before?.steps !== photo.steps) captureAssets(photo);
      if (
        !before ||
        before.updatedAt !== photo.updatedAt ||
        before.name !== photo.name ||
        before.selection !== photo.selection ||
        // Its result is ready: the thumbnail can show it.
        (prev.computing[photo.id] && !state.computing[photo.id])
      ) {
        dirty.add(photo.id);
        changed = true;
      }
    }
    for (const [id, photo] of Object.entries(prev.photos)) {
      if (state.photos[id] || forgotten.has(id)) continue;
      closed.set(id, {
        photo,
        output: outputOf(photo, prev.results[id]),
        origin: photoOrigin(id),
      });
      dirty.add(id);
      changed = true;
    }
    if (changed) schedule();
  });
  // Leaving: what waits is written now.
  const leave = () => {
    if (document.visibilityState === 'hidden' && dirty.size) schedule(0);
  };
  document.addEventListener('visibilitychange', leave);
  // Photos already open count too.
  if (worksKept()) {
    for (const id of Object.keys(usePhotoStore.getState().photos)) {
      dirty.add(id);
    }
    if (dirty.size) schedule();
  }
  return () => {
    stop();
    document.removeEventListener('visibilitychange', leave);
    if (timer) clearTimeout(timer);
  };
}

/** Saves every open photo's work again now (works turned on). */
export function saveOpenWorks() {
  for (const id of Object.keys(usePhotoStore.getState().photos)) dirty.add(id);
  schedule(0);
}

/**
 * Notes that an agent edited the photo: Recent says "Edited with Claude".
 * The work keeps the name until another agent edits it.
 */
export function noteEditedBy(photoId: string, agent: string) {
  if (editors.get(photoId) === agent) return;
  editors.set(photoId, agent);
  dirty.add(photoId);
  schedule();
}

/** A work goes: never saved again in this window. */
export function markForgotten(id: string) {
  forgotten.add(id);
  dirty.delete(id);
  closed.delete(id);
  written.delete(id);
  clearWorkSaving(id);
}

/**
 * Whether the photo's work has changes not written yet: waiting for edits
 * to pause or for its result, or being written now.
 */
export function workPending(photoId: string): boolean {
  return (
    dirty.has(photoId) ||
    closed.has(photoId) ||
    useWorkSaving.getState().state[photoId] === 'saving'
  );
}

/** Writes what waits now, as when the window is about to go. */
export function flushWorks() {
  if (dirty.size) schedule(0);
}

/** Works turned off: what was written is no longer known here. */
export function resetWorkSync() {
  written.clear();
  dirty.clear();
  closed.clear();
  pendingAssets.clear();
}
