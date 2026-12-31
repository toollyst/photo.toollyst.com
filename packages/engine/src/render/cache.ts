import { letGoOfBytes } from '../core/let-go';
import { createCanvas } from './canvas';
import { assetTableBytes, letGoAssetTables } from './gpu/asset-tables';
import {
  letGoPooledPictures,
  pooledPictureBytes,
  whenPooled,
} from './gpu/picture';
import {
  memoryBudget as budgetNow,
  heldElsewhere,
  keepMemoryBudget,
  letGoElsewhere,
  whenWorking,
  workingBytes,
} from './memory-budget';
import {
  letGoModelPictures,
  letGoSparePictures,
  modelPictureBytes,
  whenModelPicturesKept,
} from './models/model-pictures';
import { keepScratch, type Scratch, type Spill } from './scratch';
import { drewNow } from './screen/drew';
import { assets, type Entry, jobRefs, type PhotoState, photos } from './state';
import {
  letGoStrokeDrawings,
  strokeDrawingBytes,
  whenStrokesKept,
} from './strokes/stroke-cache';

/*
 * Worker only. Pixels are a cache, not the truth: the source file and the
 * steps are. One memory budget holds everything the worker keeps (the
 * user, 2026-10-24): the cached pixels, the GPU's pool of pictures and its
 * tables, and what layers' earlier strokes drew (`stroke-cache.ts`). Past
 * it, the pool goes first, then the tables and decoded assets, then
 * strokes' drawings but the newest (drawn again from the strokes), then
 * the least recently used pixels, which go to the disk's scratch when
 * there is one (`scratch.ts`) and are read back from there, else are
 * computed again when needed. Bitmaps are only ever closed from a
 * task of their own (see `scheduleSweep`), and work that awaits while
 * reading one pins it, so nothing is closed while it is being read.
 */

/** Bytes to keep; the client sets it from the machine's memory (`memoryBudgetOf`). */
export function setMemoryBudget(bytes: number) {
  keepMemoryBudget(bytes);
  scheduleSweep();
}

// A picture let go on the GPU joins the pool: it counts too, and so do
// strokes' drawings.
whenPooled(() => scheduleSweep());
whenStrokesKept(() => scheduleSweep());
whenModelPicturesKept(() => scheduleSweep());
// So does what work past memory holds while it runs (`stack/spilled.ts`),
// and what other workers hold (the model worker's models).
whenWorking(() => scheduleSweep());

/* ---------- the scratch ---------- */

/** How cached pixels become the scratch's bytes, theirs alone, and come back as they were: a copy too, the bytes are let go of. */
export type PixelCodec = {
  bytes(bitmap: ImageBitmap): Promise<ArrayBufferView>;
  bitmap(
    width: number,
    height: number,
    data: ArrayBuffer,
  ): Promise<ImageBitmap>;
};

/**
 * An 8-bit bitmap's RGBA bytes. A bitmap is kept premultiplied, and
 * reading it out and making it again premultiplies the same bytes back.
 */
const BITMAP_PIXELS: PixelCodec = {
  async bytes(bitmap) {
    const { width, height } = bitmap;
    const [canvas, context] = createCanvas(width, height);
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    canvas.width = 0;
    return data;
  },
  bitmap: (width, height, data) =>
    createImageBitmap(
      new ImageData(new Uint8ClampedArray(data), width, height),
    ),
};

let scratch: Scratch | null = null;
let codec = BITMAP_PIXELS;

/** Where pixels past the budget go (none: they are let go), and how they are written. */
export function useScratch(next: Scratch | null, pixels = BITMAP_PIXELS) {
  scratch = next;
  codec = pixels;
  keepScratch(next);
}

/** Writes `bitmap` to the scratch, keeping it open until it is written; null without one. */
function spill(bitmap: ImageBitmap): Spill | null {
  const to = scratch;
  if (!to) return null;
  pin([bitmap]);
  const name = codec
    .bytes(bitmap)
    .then(async (data) => {
      const written = await to.write(data);
      letGoOfBytes(data);
      return written;
    })
    .catch(() => null)
    .finally(() => unpin([bitmap]));
  return { scratch: to, width: bitmap.width, height: bitmap.height, name };
}

/** The pixels read back from the scratch; null when they never got there or can't be read. */
export async function unspill(
  spilled: Spill | null | undefined,
): Promise<ImageBitmap | null> {
  const name = await spilled?.name;
  if (!spilled || !name) return null;
  try {
    const data = await spilled.scratch.read(name);
    const bitmap = await codec.bitmap(spilled.width, spilled.height, data);
    letGoOfBytes(data);
    return bitmap;
  } catch {
    return null;
  }
}

/** Rows `from` up to `to` of an 8-bit picture on the scratch; null when they aren't there. */
export async function unspillRows(
  { scratch: on, width, name: written }: Spill,
  from: number,
  to: number,
): Promise<ImageBitmap | null> {
  const name = await written;
  if (!name || codec !== BITMAP_PIXELS) return null;
  const row = width * 4;
  const data = await on.read(name, from * row, (to - from) * row);
  const bitmap = await codec.bitmap(width, to - from, data);
  letGoOfBytes(data);
  return bitmap;
}

/** Removes pixels from the scratch: what they were the pixels of changed or closed. */
export function forgetSpill(spilled: Spill | null | undefined) {
  if (!spilled) return;
  void spilled.name.then((name) => {
    if (name) spilled.scratch.remove(name);
  });
}

/** Removes every file a photo has on the scratch (it closes). */
export function forgetSpills(photo: PhotoState) {
  forgetSpill(photo.sourceSpill);
  photo.sourceSpill = null;
  for (const entry of photo.steps.values()) forgetSpill(entry.spill);
}

/* ---------- pins and sweeping ---------- */

/** Bitmaps being read by work that awaits, with how many readers each has. */
const pins = new Map<ImageBitmap, number>();
/** Bitmaps no photo may hold any more, closed on the next sweep. */
const retired = new Set<ImageBitmap>();

export function pin(bitmaps: (ImageBitmap | null | undefined)[]) {
  for (const bitmap of bitmaps) {
    if (bitmap) pins.set(bitmap, (pins.get(bitmap) ?? 0) + 1);
  }
}

export function unpin(bitmaps: (ImageBitmap | null | undefined)[]) {
  for (const bitmap of bitmaps) {
    if (!bitmap) continue;
    const count = (pins.get(bitmap) ?? 1) - 1;
    if (count > 0) pins.set(bitmap, count);
    else pins.delete(bitmap);
  }
  scheduleSweep();
}

/** Keeps bitmaps open while `work` reads them across awaits. */
export async function reading<T>(
  bitmaps: (ImageBitmap | null | undefined)[],
  work: () => Promise<T>,
): Promise<T> {
  pin(bitmaps);
  try {
    return await work();
  } finally {
    unpin(bitmaps);
  }
}

export function retire(bitmaps: (ImageBitmap | null | undefined)[]) {
  for (const bitmap of bitmaps) if (bitmap) retired.add(bitmap);
  scheduleSweep();
}

/**
 * Closes pixels that belong to this work alone: now, or, when something
 * still reads them (a model that goes on past the drawing that asked it),
 * once nothing does.
 */
export function letGoOf(bitmap: ImageBitmap) {
  if (pins.has(bitmap)) retire([bitmap]);
  else bitmap.close();
}

/** Every bitmap a photo holds. Passed-through steps share their input's. */
export function held(photo: PhotoState): Set<ImageBitmap> {
  const out = new Set<ImageBitmap>();
  if (photo.source) out.add(photo.source);
  if (photo.proxy) out.add(photo.proxy);
  for (const entry of [...photo.steps.values(), ...photo.previews.values()]) {
    if (entry.bitmap) out.add(entry.bitmap);
  }
  if (photo.screen) {
    const { overalls, cut } = photo.screen;
    for (const { bitmap } of overalls.values()) out.add(bitmap);
    if (cut) out.add(cut.bitmap);
  }
  if (photo.final?.bitmap) out.add(photo.final.bitmap);
  return out;
}

const bytesOf = (bitmaps: Iterable<ImageBitmap>) => {
  let total = 0;
  for (const bitmap of bitmaps) total += bitmap.width * bitmap.height * 4;
  return total;
};

let sweepScheduled = false;

/*
 * Closing happens in a task of its own. Work hands a bitmap from one await to
 * the next within microtasks, and pins it before any real wait, so a sweep
 * never runs between getting a bitmap and pinning it.
 */
export function scheduleSweep() {
  if (sweepScheduled) return;
  sweepScheduled = true;
  setTimeout(sweep, 0);
}

function sweep() {
  sweepScheduled = false;
  trim();
  const live = new Set<ImageBitmap>();
  for (const photo of photos.values()) {
    for (const bitmap of held(photo)) live.add(bitmap);
  }
  for (const asset of assets.values()) {
    if (asset.bitmap) live.add(asset.bitmap);
  }
  for (const bitmap of retired) {
    if (live.has(bitmap) || pins.has(bitmap)) continue;
    bitmap.close();
    retired.delete(bitmap);
  }
}

/* ---------- trimming ---------- */

/**
 * Photos other photos read (collage, PDF pages, a layer clipped by one) and
 * photos that read others: the same walk as the chains (`jobRefs`).
 */
function linked(): Set<PhotoState> {
  const out = new Set<PhotoState>();
  for (const photo of photos.values()) {
    for (const job of photo.jobs) {
      if (!job.enabled) continue;
      const refs = jobRefs(job);
      if (!refs.length) continue;
      out.add(photo);
      for (const id of refs) {
        const ref = photos.get(id);
        if (ref) out.add(ref);
      }
    }
  }
  return out;
}

/**
 * Lets go until the budget holds: the GPU's pool, the model worker's idle
 * models, its tables and the decoded assets first, then strokes' drawings but the newest two, then
 * whole photos, least recently used first, then previews, then in-between
 * steps, then the newest strokes' drawings. The newest photo's source and result
 * stay, and so does every result another photo reads. A source's and a
 * step's pixels go to the scratch when there is one.
 */
export function trim() {
  const memoryBudget = budgetNow();
  const all = [...photos.values()];
  const decoded = [...assets.values()].filter((asset) => asset.bitmap);
  let total =
    bytesOf(new Set(all.flatMap((photo) => [...held(photo)]))) +
    bytesOf(decoded.map((asset) => asset.bitmap as ImageBitmap)) +
    assetTableBytes() +
    pooledPictureBytes() +
    strokeDrawingBytes() +
    modelPictureBytes() +
    workingBytes() +
    heldElsewhere();
  if (total <= memoryBudget) return;
  // Pictures the GPU keeps only to make the next one sooner go first.
  total -= letGoPooledPictures(total - memoryBudget);
  if (total <= memoryBudget) return;
  // Then models the model worker keeps loaded but idle, the least recently
  // used first: opened again from the device's files when next asked.
  total -= letGoElsewhere(total - memoryBudget);
  if (total <= memoryBudget) return;
  // Then tables on the GPU (a LUT's): read and put up again when asked.
  total -= letGoAssetTables(total - memoryBudget);
  if (total <= memoryBudget) return;
  // What models drew for photos that are closed.
  total -= letGoSparePictures();
  if (total <= memoryBudget) return;
  // Decoded assets first: decoding them again is quick.
  for (const asset of decoded.sort((a, b) => a.used - b.used)) {
    if (total <= memoryBudget) return;
    const bitmap = asset.bitmap as ImageBitmap;
    asset.bitmap = null;
    total -= bytesOf([bitmap]);
    retire([bitmap]);
  }
  // What strokes drew, drawn again from them when needed, but the newest
  // two: what the layer being painted (preview and full size) goes on from.
  total -= letGoStrokeDrawings(total - memoryBudget, 2);
  if (total <= memoryBudget) return;
  const byAge = all.sort((a, b) => a.used - b.used);
  const newest = byAge.at(-1);
  const keep = linked();
  for (const photo of byAge) {
    if (total <= memoryBudget) return;
    if (photo === newest || keep.has(photo)) continue;
    const bitmaps = held(photo);
    if (!bitmaps.size) continue;
    total -= bytesOf(bitmaps);
    spillPhoto(photo);
    photo.source = null;
    photo.proxy = null;
    for (const entry of photo.steps.values()) entry.bitmap = null;
    for (const entry of photo.previews.values()) entry.bitmap = null;
    if (photo.screen) {
      photo.screen.overalls.clear();
      photo.screen.cut = null;
    }
    if (photo.final) photo.final.bitmap = null;
    retire([...bitmaps]);
  }
  // What models drew of the photos, to the disk: only a change of the layer
  // it is for reads it again.
  total -= letGoModelPictures(total - memoryBudget);
  if (total <= memoryBudget) return;
  // Previews go first: they are quick to compute again.
  const oldest = (kind: 'previews' | 'steps') =>
    byAge
      .flatMap((photo) =>
        [...photo[kind].values()].map((entry) => ({ photo, entry })),
      )
      .sort((a, b) => a.entry.used - b.entry.used);
  const entries = [...oldest('previews'), ...oldest('steps')];
  for (const { photo, entry } of entries) {
    if (total <= memoryBudget) return;
    const bitmap = entry.bitmap;
    if (!bitmap) continue;
    entry.bitmap = null;
    // Shared with the source, the result or another step: nothing to gain.
    if (held(photo).has(bitmap)) {
      entry.bitmap = bitmap;
      continue;
    }
    total -= bytesOf([bitmap]);
    // A step's pixels to the disk; a preview is quicker to compute again.
    if (isStep(entry)) entry.spill ??= spill(bitmap);
    retire([bitmap]);
  }
  // The newest strokes' drawings, and last what models drew that has no
  // room on the disk: minutes of work, so not what photos use as they are.
  total -= letGoStrokeDrawings(total - memoryBudget);
  if (total <= memoryBudget) return;
  const inUse = new Set(
    all.flatMap((photo) => drewNow(photo).map(({ key }) => key)),
  );
  letGoModelPictures(total - memoryBudget, { inUse });
}

const isStep = (entry: { bitmap: ImageBitmap | null }): entry is Entry =>
  'report' in entry;

/** A photo's source let go of now, once it is on the scratch; kept without one, or while something reads it. */
export function restSource(photo: PhotoState) {
  const { source } = photo;
  if (!source) return;
  photo.sourceSpill ??= spill(source);
  void photo.sourceSpill?.name.then((name) => {
    if (!name || photo.source !== source || pins.has(source)) return;
    photo.source = null;
    retire([source]);
  });
}

/**
 * A photo's source and steps written to the scratch as it is let go, each
 * picture once (a step that passed its input through shares its pixels)
 * and only when it is not there already (read back since, unchanged).
 */
function spillPhoto(photo: PhotoState) {
  const written = new Set<ImageBitmap>();
  if (photo.source) {
    written.add(photo.source);
    photo.sourceSpill ??= spill(photo.source);
  }
  for (const entry of photo.steps.values()) {
    if (!entry.bitmap || written.has(entry.bitmap)) continue;
    written.add(entry.bitmap);
    entry.spill ??= spill(entry.bitmap);
  }
}
