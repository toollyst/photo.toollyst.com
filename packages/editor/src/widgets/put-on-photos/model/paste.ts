import {
  type PhotoDocument,
  photoLight,
  rawStep,
  type SkippedCommand,
  stepAssets,
} from '@photo/doc';
import { type Size, sameData } from '@photo/engine';
import { create } from 'zustand';

import {
  assetBlob,
  isRawPhoto,
  letAssetsGo,
  type Photo,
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
  keepWorkThumb,
  linkOf,
  readKeptWork,
  rewriteKeptDocument,
} from '../../../features/works';
import { eachOf } from '../../../shared/lib/each-of';
import { isRaw } from '../../../shared/lib/image';
import type { Edits } from './edits';
import { type PasteHow, pasteMaking, plainOn } from './made';
import { haveAssets, type Making } from './making';

/*
 * What is put on many photos (edits, a preset, an action): open ones get it
 * as an edit each, kept works that aren't open have their settings changed
 * without opening them and their thumbnails drawn anew after. All of it is taken back at once, as
 * long as no one changed a photo since.
 */

/** The kept works whose thumbnail doesn't show their edits yet. */
export const useRedrawn = create<{ ids: ReadonlySet<string> }>()(() => ({
  ids: new Set(),
}));

/** How many changes each of them waits for: one may come on another. */
const waiting = new Map<string, number>();

const waits = (ids: Iterable<string>, on: boolean) => {
  for (const id of ids) {
    const count = (waiting.get(id) ?? 0) + (on ? 1 : -1);
    if (count > 0) waiting.set(id, count);
    else waiting.delete(id);
  }
  useRedrawn.setState({ ids: new Set(waiting.keys()) });
};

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
  /** What was passed by, of an action, by photo. */
  skipped: ReadonlyMap<string, SkippedCommand[]>;
  /** Taken back: how many are as they were, and how many were changed since and stay (`stay`: those). */
  undo: () => Promise<{ back: number; kept: number; stay: string[] }>;
  /** Every thumbnail is drawn, or none is any more. */
  drawn: Promise<void>;
};

/** Kept works changed at once: their files are what takes the time. */
const AT_ONCE = 8;

let pastes = 0;

const isSameLayers = (a: PhotoDocument, b: PhotoDocument) =>
  sameData(a.steps, b.steps) && sameData(a.groups, b.groups);

/** Its document with it, the photo looked at where that is needed; null when it can't be read. */
async function made(
  id: string,
  document: PhotoDocument,
  size: Size,
  isRawFile: boolean,
  making: Making,
  signal?: AbortSignal,
) {
  const reads = making.light && isRawFile && !rawStep(document);
  if (!making.looks && !reads) {
    return making.make(document, { on: plainOn(document), size, look: null });
  }
  return inTurn(async () => {
    if (signal?.aborted) return { document };
    const look = await PhotoApart.open(id);
    if (!look) return null;
    try {
      return await making.make(document, {
        on: making.light ? await look.light() : plainOn(document),
        size: look.size,
        look,
      });
    } finally {
      look.close();
    }
  });
}

type Skipped = SkippedCommand[] | undefined;

/** Puts it on an open photo, as one edit; whether it changed. */
const onOpen = (id: string, making: Making, key: string) =>
  withCameraData(
    id,
    async (): Promise<{ changed: boolean; skipped?: Skipped }> => {
      // Changed while it was worked out: worked out again, of what it is then.
      for (let turn = 0; turn < 3; turn++) {
        const photo = usePhotoStore.getState().photos[id];
        if (!photo) break;
        const { source } = photo;
        const done = await made(id, photo, source, isRawPhoto(id), making);
        if (!done) throw new Error('The photo can’t be read.');
        const { document: next, skipped } = done;
        if (next === photo) return { changed: false, skipped };
        await haveAssets(making, next);
        let isStale = false;
        const isSame = isSameLayers(next, photo) && next.area === photo.area;
        usePhotoStore.getState().edit(id, (now: Photo) => {
          isStale = now.steps !== photo.steps || now.groups !== photo.groups;
          if (isStale || isSame) return null;
          return {
            label: making.label,
            steps: next.steps,
            groups: next.groups,
            selection: next.selection,
            area: next.area ?? null,
            ...(next.layout ? { layout: next.layout } : {}),
            placed: true,
            key,
            result: undefined,
          };
        });
        letAssetsGo(stepAssets(next.steps));
        if (!isStale) return { changed: !isSame, skipped };
      }
      return { changed: false };
    },
  );

/** What a kept work newly needs of what its document draws. */
async function newAssets(
  { assets: has, linked: links }: WorkRecord,
  document: PhotoDocument,
  making: Making,
) {
  const linked: Record<string, AssetLink> = {};
  const assets = new Map<string, Blob>();
  for (const id of stepAssets(document.steps)) {
    if (has.includes(id) || links[id]) continue;
    // What it brings, or what was made of the photo just now: its camera
    // data, layers made pixels.
    const kept = (await making.keep(id)) ?? (await linkOf(id)) ?? assetBlob(id);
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

type OnKept =
  | { before: Before; skipped?: Skipped }
  | { same: true; skipped?: Skipped }
  | 'open'
  | 'failed';

const isRawSource = ({ source }: WorkRecord) =>
  source.kind === 'file' &&
  isRaw({ name: source.inProject ?? source.name, type: source.type });

/** Puts it on a kept work that isn't open. */
async function onKept(
  id: string,
  making: Making,
  key: string,
  signal?: AbortSignal,
): Promise<OnKept> {
  const kept = await readKeptWork(id);
  if (!kept) return 'failed';
  const { record, document } = kept;
  const done = await made(
    id,
    document,
    record,
    isRawSource(record),
    making,
    signal,
  );
  if (!done) return 'failed';
  const { document: next, skipped } = done;
  if (isSameLayers(next, document)) return { same: true, skipped };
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
        ...(await newAssets(now.record, next, making)),
        edit: { label: making.label, key },
      };
    },
    () => {
      isOpen = true;
      return false;
    },
  );
  // Written with it: what no one else draws goes from the window.
  letAssetsGo(stepAssets(next.steps));
  if (isOpen) return 'open';
  if (isStale) return onKept(id, making, key, signal);
  return did ? { before, skipped } : 'failed';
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
  // Changed again since: whoever did draws it.
  const now = await readKeptWork(id);
  if (!now || !isSameLayers(now.document, document)) return;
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
 * Puts it on photos, a few at once. `onDone` hears how many are done;
 * `signal` ends it, those done staying so. The thumbnails of kept works
 * follow (`drawn`), those first that were changed first.
 */
export async function putOnPhotos(
  making: Making,
  ids: readonly string[],
  {
    onDone,
    signal,
  }: { onDone?: (done: number) => void; signal?: AbortSignal } = {},
): Promise<Pasted> {
  const key = `paste:${++pastes}`;
  const changed: string[] = [];
  const failed: string[] = [];
  const skipped = new Map<string, SkippedCommand[]>();
  const before = new Map<string, Before>();
  /** Those whose thumbnail is still to be drawn. */
  const undrawn = new Set<string>();
  const settled = (ids: readonly string[]) =>
    waits(
      ids.filter((id) => undrawn.delete(id)),
      false,
    );
  const all = [...new Set(ids)];
  let done = 0;
  const one = async (id: string) => {
    if (signal?.aborted) return;
    const passed = (by: Skipped) => by?.length && skipped.set(id, by);
    try {
      const isOpen = !!usePhotoStore.getState().photos[id];
      const did: OnKept = isOpen
        ? 'open'
        : await onKept(id, making, key, signal);
      if (did === 'open') {
        const open = await onOpen(id, making, key);
        if (open.changed) changed.push(id);
        passed(open.skipped);
      } else if (did === 'failed') failed.push(id);
      else {
        passed(did.skipped);
        if ('before' in did) {
          changed.push(id);
          before.set(id, did.before);
          undrawn.add(id);
          waits([id], true);
        }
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
      settled([id]);
    }
  })().finally(() => settled([...undrawn]));

  const undo = async () => {
    isBack = true;
    settled([...undrawn]);
    const stay: string[] = [];
    await eachOf(changed, AT_ONCE, async (id) => {
      if (!(await takenBack(id, key, before.get(id)))) stay.push(id);
    });
    return { back: changed.length - stay.length, kept: stay.length, stay };
  };
  return { changed, failed, skipped, undo, drawn };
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
            edit: { label: '', key },
            back: { record: before.record, thumb: before.thumb },
          }
        : null,
    // Opened since, and maybe worked on: it is the person's.
    () => false,
  ));
}

/** One photo's edits, or a preset, put on photos (`putOnPhotos`). */
export const pasteEdits = (
  edits: Edits,
  ids: readonly string[],
  how: PasteHow,
  options?: Parameters<typeof putOnPhotos>[2],
) => putOnPhotos(pasteMaking(edits, how), ids, options);
