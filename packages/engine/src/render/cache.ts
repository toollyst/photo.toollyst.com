import { assetTableBytes, letGoAssetTables } from './gpu/asset-tables';
import { assets, jobRefs, type PhotoState, photos } from './state';

/*
 * Worker only. Pixels are a cache, not the truth: the source file and the
 * steps are. When the pixels kept pass the memory budget, the least recently
 * used are let go and computed again if they are needed. Bitmaps are only
 * ever closed from a task of their own (see `scheduleSweep`), and work that
 * awaits while reading one pins it, so nothing is closed while it is being
 * read.
 */

/** Pixel bytes to keep; the client sets it from the device's memory. */
let memoryBudget = 1024 * 1024 * 1024;

export function setMemoryBudget(bytes: number) {
  memoryBudget = bytes;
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

/** Every bitmap a photo holds. Passed-through steps share their input's. */
export function held(photo: PhotoState): Set<ImageBitmap> {
  const out = new Set<ImageBitmap>();
  if (photo.source) out.add(photo.source);
  if (photo.proxy) out.add(photo.proxy);
  for (const entry of [...photo.steps.values(), ...photo.previews.values()]) {
    if (entry.bitmap) out.add(entry.bitmap);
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
 * Lets go of pixels until the budget holds: first whole photos, least
 * recently used first, then previews, then in-between steps. The newest photo's source and
 * result stay, and so does every result another photo reads.
 */
export function trim() {
  const all = [...photos.values()];
  const decoded = [...assets.values()].filter((asset) => asset.bitmap);
  let total =
    bytesOf(new Set(all.flatMap((photo) => [...held(photo)]))) +
    bytesOf(decoded.map((asset) => asset.bitmap as ImageBitmap)) +
    assetTableBytes();
  if (total <= memoryBudget) return;
  // Tables on the GPU (a LUT's) first: read and put up again when asked.
  total -= letGoAssetTables(total - memoryBudget);
  if (total <= memoryBudget) return;
  // Decoded assets first: decoding them again is quick.
  for (const asset of decoded.sort((a, b) => a.used - b.used)) {
    if (total <= memoryBudget) return;
    const bitmap = asset.bitmap as ImageBitmap;
    asset.bitmap = null;
    total -= bytesOf([bitmap]);
    retire([bitmap]);
  }
  const byAge = all.sort((a, b) => a.used - b.used);
  const newest = byAge.at(-1);
  const keep = linked();
  for (const photo of byAge) {
    if (total <= memoryBudget) return;
    if (photo === newest || keep.has(photo)) continue;
    const bitmaps = held(photo);
    if (!bitmaps.size) continue;
    total -= bytesOf(bitmaps);
    photo.source = null;
    photo.proxy = null;
    for (const entry of photo.steps.values()) entry.bitmap = null;
    for (const entry of photo.previews.values()) entry.bitmap = null;
    if (photo.final) photo.final.bitmap = null;
    retire([...bitmaps]);
  }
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
    retire([bitmap]);
  }
}
