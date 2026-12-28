import {
  type DevelopOn,
  type PhotoDocument,
  photoLight,
  rawStep,
  stepAssets,
} from '@photo/doc';
import { sameData } from '@photo/engine';
import { create } from 'zustand';

import {
  addAsset,
  assetBlob,
  cameraData,
  isRawPhoto,
  type Photo,
  photoPorts,
  usePhotoStore,
  withCameraData,
} from '../../../entities/photo';
import {
  type AssetLink,
  readWorkThumb,
  THUMB_BOX,
  type WorkRecord,
} from '../../../entities/work';
import { PhotoApart } from '../../../features/open-photo';
import {
  type KeptWork,
  keepWorkThumb,
  linkOf,
  readKeptWork,
  rewriteKeptDocument,
} from '../../../features/works';
import { eachOf } from '../../../shared/lib/each-of';
import { isRaw } from '../../../shared/lib/image';
import type { Edits } from './edits';
import { looksAt, madeOn, type PasteHow, plainOn, setsLight } from './made';

/*
 * Edits put on many photos: open ones get them as an edit each, kept works
 * that aren't open have their settings changed without opening them and
 * their thumbnails drawn anew after. All of it is taken back at once, as
 * long as no one changed a photo since.
 */

/** The kept works whose thumbnail doesn't show their edits yet. */
export const useRedrawn = create<{ ids: ReadonlySet<string> }>()(() => ({
  ids: new Set(),
}));

const waits = (ids: Iterable<string>, on: boolean) =>
  useRedrawn.setState(({ ids: now }) => {
    const next = new Set(now);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    return { ids: next };
  });

/** A kept work as it was before, and what it was changed to. */
type Before = {
  record: WorkRecord;
  document: PhotoDocument;
  thumb: Blob | null;
  after: PhotoDocument;
};

/** What was done, and how it is taken back. */
export type Pasted = {
  /** The photos that changed. */
  changed: string[];
  /** Those that couldn't be read. */
  failed: string[];
  /** Taken back: how many are as they were, and how many were changed since and stay. */
  undo: () => Promise<{ back: number; kept: number }>;
  /** Every thumbnail is drawn, or none is any more. */
  drawn: Promise<void>;
};

/** Kept works changed at once: their files are what takes the time. */
const AT_ONCE = 8;

let pastes = 0;

/** An asset the edits draw, in the window: a kept work's own is read with it. */
export async function haveAssets(edits: Edits, document: PhotoDocument) {
  const missing = stepAssets(document.steps).filter((id) => !assetBlob(id));
  let isLinked = false;
  for (const id of missing) {
    const kept = await edits.keep(id);
    if (kept instanceof Blob) addAsset(kept, id);
    else if (kept) isLinked = true;
  }
  if (!isLinked || !edits.photoId) return;
  // Pixels in a file of the person's come with the work they are of.
  (await PhotoApart.open(edits.photoId).catch(() => null))?.close();
}

/** Puts them on an open photo, as one edit; whether it changed. */
const onOpen = (id: string, edits: Edits, how: PasteHow, key: string) =>
  withCameraData(id, async (): Promise<boolean> => {
    // Changed while it was worked out: worked out again, of what it is then.
    for (let turn = 0; turn < 3; turn++) {
      const photo = usePhotoStore.getState().photos[id];
      if (!photo) return false;
      const on: DevelopOn =
        setsLight(how) && isRawPhoto(id) && !rawStep(photo)
          ? { raw: true, linear: await cameraData(id) }
          : plainOn(photo);
      const next = await madeOn(photo, edits, how, {
        on,
        size: photo.source,
        ports: looksAt(edits, how) ? photoPorts(id) : undefined,
      });
      if (next === photo) return false;
      await haveAssets(edits, next);
      let isStale = false;
      usePhotoStore.getState().edit(id, (now: Photo) => {
        isStale = now.steps !== photo.steps || now.groups !== photo.groups;
        if (isStale || sameData(next.steps, photo.steps)) return null;
        return {
          label: edits.photoId
            ? `Paste edits from ${edits.name}`
            : `Preset ${edits.name}`,
          steps: next.steps,
          groups: next.groups,
          selection: next.selection,
          placed: true,
          key,
          result: undefined,
        };
      });
      if (!isStale) return !sameData(next.steps, photo.steps);
    }
    return false;
  });

/** What a kept work newly needs of what its document draws. */
async function newAssets(
  { assets: has, linked: links }: WorkRecord,
  document: PhotoDocument,
  edits: Edits,
) {
  const linked: Record<string, AssetLink> = {};
  const assets = new Map<string, Blob>();
  for (const id of stepAssets(document.steps)) {
    if (has.includes(id) || links[id]) continue;
    // The edits', or the photo's own camera data read just now.
    const kept = (await edits.keep(id)) ?? (await linkOf(id)) ?? assetBlob(id);
    if (kept instanceof Blob) assets.set(id, kept);
    else if (kept) linked[id] = kept;
  }
  return { linked, assets };
}

/** The photos opened to be looked at, one at a time: each may fill the memory. */
let looking: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const made = looking.then(work, work);
  looking = made.catch(() => {});
  return made;
}

type OnKept = { before: Before } | 'same' | 'open' | 'failed';

/** A kept work's document with the edits on it; null when its photo can't be read. */
function madeKept(
  { record, document }: KeptWork,
  edits: Edits,
  how: PasteHow,
  signal?: AbortSignal,
): Promise<PhotoDocument | null> {
  const { source } = record;
  const isRawFile =
    source.kind === 'file' &&
    isRaw({ name: source.inProject ?? source.name, type: source.type });
  const needs = looksAt(edits, how);
  const reads = setsLight(how) && isRawFile && !rawStep(document);
  if (!needs && !reads) {
    return madeOn(document, edits, how, {
      on: plainOn(document),
      size: record,
    });
  }
  return inTurn(async () => {
    if (signal?.aborted) return document;
    const apart = await PhotoApart.open(record.id);
    if (!apart) return null;
    try {
      return await madeOn(document, edits, how, {
        on: setsLight(how) ? await apart.light() : plainOn(document),
        size: apart.size,
        ports: needs ? apart.ports : undefined,
      });
    } finally {
      apart.close();
    }
  });
}

/** Puts them on a kept work that isn't open. */
async function onKept(
  id: string,
  edits: Edits,
  how: PasteHow,
  signal?: AbortSignal,
): Promise<OnKept> {
  const kept = await readKeptWork(id);
  const next = kept && (await madeKept(kept, edits, how, signal));
  if (!kept || !next) return 'failed';
  const { record, document } = kept;
  if (sameData(next.steps, document.steps)) return 'same';
  const thumb = await readWorkThumb(id);
  const before: Before = {
    record,
    document,
    // Its bytes: the file is written over.
    thumb:
      thumb &&
      new Blob([await thumb.arrayBuffer()], { type: record.thumb?.type }),
    after: next,
  };
  let isStale = false;
  let isOpen = false;
  const did = await rewriteKeptDocument(
    id,
    async (now) => {
      isStale = !sameData(now.document, document);
      if (isStale) return null;
      return {
        document: next,
        ...(await newAssets(now.record, next, edits)),
        undoable: true,
      };
    },
    () => {
      isOpen = true;
      return false;
    },
  );
  if (isOpen) return 'open';
  if (isStale) return onKept(id, edits, how, signal);
  return did ? { before } : 'failed';
}

/** A picture as a thumbnail's file. */
async function thumbOf(picture: ImageBitmap) {
  const { width, height } = picture;
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('bitmaprenderer')?.transferFromImageBitmap(picture);
  const blob = await canvas.convertToBlob({
    type: 'image/webp',
    quality: 0.82,
  });
  return { blob, width, height };
}

/** Draws a kept work's thumbnail as its edits are now. */
async function redraw(id: string, document: PhotoDocument) {
  const apart = await PhotoApart.glance(id, document);
  if (!apart) return;
  try {
    await keepWorkThumb(
      id,
      document,
      await thumbOf(await apart.draw(document, THUMB_BOX)),
    );
  } finally {
    apart.close();
  }
}

/** How bright the photo the edits are of is with them, for others to be as bright; null when it can't be told. */
export async function lightOf({
  photoId,
  document,
}: Edits): Promise<number | null> {
  const apart = photoId ? await PhotoApart.open(photoId) : null;
  if (!apart) return null;
  try {
    return await photoLight(document, apart.ports);
  } finally {
    apart.close();
  }
}

/**
 * Puts edits on photos, a few at once. `onDone` hears how many are
 * done; `signal` ends it, those done staying so. The thumbnails of kept
 * works follow (`drawn`), those first that were changed first.
 */
export async function pasteEdits(
  edits: Edits,
  ids: readonly string[],
  how: PasteHow,
  {
    onDone,
    signal,
  }: { onDone?: (done: number) => void; signal?: AbortSignal } = {},
): Promise<Pasted> {
  const key = `paste:${++pastes}`;
  const changed: string[] = [];
  const failed: string[] = [];
  const before = new Map<string, Before>();
  const all = [...new Set(ids)];
  let done = 0;
  const one = async (id: string) => {
    if (signal?.aborted) return;
    try {
      const isOpen = !!usePhotoStore.getState().photos[id];
      let made: OnKept = isOpen ? 'open' : await onKept(id, edits, how, signal);
      if (made === 'open') {
        if (await onOpen(id, edits, how, key)) changed.push(id);
        made = 'same';
      }
      if (made === 'failed') failed.push(id);
      else if (made !== 'same') {
        changed.push(id);
        before.set(id, made.before);
        waits([id], true);
      }
    } catch {
      failed.push(id);
    }
    done++;
    onDone?.(done);
  };
  await eachOf(all, AT_ONCE, one);
  // As they were asked for, whichever was done first.
  const order = new Map(all.map((id, n) => [id, n]));
  const inOrder = (a: string, b: string) =>
    (order.get(a) ?? 0) - (order.get(b) ?? 0);
  changed.sort(inOrder);

  let isBack = false;
  const drawn = (async () => {
    for (const id of changed) {
      const after = before.get(id)?.after;
      if (isBack) break;
      if (!after) continue;
      await redraw(id, after).catch(() => {});
      waits([id], false);
    }
  })().finally(() => waits(before.keys(), false));

  const undo = async () => {
    isBack = true;
    waits(before.keys(), false);
    let back = 0;
    await eachOf(changed, AT_ONCE, async (id) => {
      if (await takenBack(id, key, before.get(id))) back++;
    });
    return { back, kept: changed.length - back };
  };
  return { changed, failed, undo, drawn };
}

/** A photo as it was before them; false when it was changed since. */
async function takenBack(id: string, key: string, before?: Before) {
  const { undoStack, undo } = usePhotoStore.getState();
  if (!before) {
    if (undoStack[id]?.at(-1)?.key !== key) return false;
    undo(id);
    return true;
  }
  return !!(await rewriteKeptDocument(
    id,
    async ({ document }) =>
      sameData(document, before.after)
        ? {
            document: before.document,
            linked: before.record.linked,
            assets: new Map(),
            back: { record: before.record, thumb: before.thumb },
          }
        : null,
    // Opened since, and maybe worked on: it is the person's.
    () => false,
  ));
}
