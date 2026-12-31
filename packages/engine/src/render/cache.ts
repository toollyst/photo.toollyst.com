import { assetTableBytes, letGoAssetTables } from './gpu/asset-tables';
import { onDeviceLost } from './gpu/device';
import {
  keptDrawingBytes,
  letGoKeptDrawings,
  whenDrawingsKept,
} from './gpu/paint/kept-drawings';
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
import { keepScratch, type Scratch } from './scratch';
import { assets, type Entry, jobRefs, type PhotoState, photos } from './state';
import {
  letGoStrokeDrawings,
  strokeDrawingBytes,
  whenStrokesKept,
} from './strokes/stroke-cache';
import {
  closeSurface,
  FLOAT_TILES,
  forgetSurfaceSpill,
  isGone,
  type Surface,
  spillSurface,
  surfaceBytes,
  type TileCodec,
  unspillSurface,
} from './surface';

/*
 * Worker only. Pixels are a cache, not the truth: the source file and the
 * steps are. One memory budget holds everything the worker keeps (the
 * user, 2026-10-24): the cached surfaces (GPU pictures, `surface.ts`), the
 * GPU's pool of pictures and its tables, what layers and masks drew from
 * their values alone (`gpu/paint/kept-drawings.ts`) and what layers' earlier
 * strokes drew (`stroke-cache.ts`). Past it, the pool goes first, then the
 * tables, the drawings from values and decoded assets, then strokes'
 * drawings but the newest (drawn again from the strokes), then the least
 * recently used pixels, which go to the disk's scratch when there is one
 * (`scratch.ts`) and are read back from there exactly as they were (every
 * float's bits), else are computed again when needed. A lost device (`gpu/device.ts`) takes every picture on it at
 * once: what was spilled is read back, the rest computed again
 * (`forgetLost`). Pixels are only ever closed from a task of their own
 * (see `scheduleSweep`), and work that awaits while reading them pins
 * them, so nothing is closed while it is being read.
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
whenDrawingsKept(() => scheduleSweep());
// So does what work past memory holds while it runs (`stack/spilled.ts`),
// and what other workers hold (the model worker's models).
whenWorking(() => scheduleSweep());

/** What the cache keeps: surfaces, and assets decoded in 8 bits (what draws an area's shape). */
export type Held = Surface | ImageBitmap;

const isBitmap = (each: Held): each is ImageBitmap => !('tiles' in each);

/* ---------- the scratch ---------- */

let scratch: Scratch | null = null;
let codec: TileCodec = FLOAT_TILES;

/** Where pixels past the budget go (none: they are let go), and how tiles are written. */
export function setScratch(next: Scratch | null, tiles = FLOAT_TILES) {
  scratch = next;
  codec = tiles;
  fullSince = null;
  keepScratch(next);
}

/** Surfaces written to the scratch, and where they went: the same pixels. */
const spilledAs = new WeakMap<Surface, Surface>();
/** Surfaces closed: their pictures are gone, or their files on the scratch. */
const closed = new WeakSet<Surface>();

/**
 * When the scratch last refused a write (a full disk), till files leave
 * it: nothing more is written meanwhile, else every band of a long merge
 * would write to the full disk again. Other files on the disk may go too:
 * after `FULL_FOR_MS` it is tried again. Pixels that could not be read off
 * the device to write (a lost device) leave the scratch as it is.
 */
let fullSince: number | null = null;
const FULL_FOR_MS = 30_000;
const isFull = () => fullSince !== null && Date.now() - fullSince < FULL_FOR_MS;

/** Pixels let go that only their own write to the scratch keeps open (`spill`). */
const writing = new Set<Held>();

/**
 * Writes `surface` to the scratch, keeping it open until it is written;
 * null without one, or while it is full. A write that fails leaves the
 * copy unreadable (`forgetUnreadable`) at once, not when it is read.
 */
function spill(surface: Surface): Surface | null {
  const to = scratch;
  if (!to || isFull() || isGone(surface)) return null;
  pin([surface]);
  writing.add(surface);
  const { spilled, written } = spillSurface(surface, to, codec);
  void written.then((how) => {
    writing.delete(surface);
    unpin([surface]);
    if (how === 'all') return;
    forgetUnreadable(spilled);
    // Its files that did get there went with it. Refused: the disk is
    // full, though they left.
    if (how === 'refused') fullSince = Date.now();
  });
  spilledAs.set(surface, spilled);
  return spilled;
}

/**
 * Where `surface`'s pixels are on the scratch as it is let go: `kept` when
 * they are there already (read back since, unchanged), else written now.
 */
function spillOnce(surface: Surface, kept: Surface | null | undefined) {
  if (!kept) return spill(surface);
  spilledAs.set(surface, kept);
  return kept;
}

/** Whether pixels let go now would go to the scratch: there is one, not full. */
export const canSpill = () => !!scratch && !isFull();

/** Where `surface`'s pixels were written to the scratch (the engine let them go there); null if they were not, or can't be read there. */
export function movedTo(surface: Surface): Surface | null {
  const spilled = spilledAs.get(surface);
  return spilled && !unreadable.has(spilled) ? spilled : null;
}

/** Spills found not to read back (their write failed, or their files are gone). */
const unreadable = new WeakSet<Surface>();

/**
 * Forgets pixels on the scratch that can't be read back (their write
 * failed: a full disk): whoever kept them there reads them no more, and
 * decodes or computes them again.
 */
export function forgetUnreadable(spilled: Surface) {
  unreadable.add(spilled);
  for (const photo of photos.values()) {
    if (photo.sourceSpill === spilled) photo.sourceSpill = null;
    if (photo.final?.spill === spilled) photo.final.spill = null;
    for (const entry of photo.steps.values()) {
      if (entry.spill === spilled) entry.spill = null;
    }
  }
  forgetSpill(spilled);
}

/** Whether `surface` was closed: its pictures are gone, or its files (`forgetSpill`). */
export const isClosed = (surface: Surface) => closed.has(surface);

/** The pixels read back from the scratch; null when they never got there or can't be read. */
export async function unspill(
  spilled: Surface | null | undefined,
): Promise<Surface | null> {
  return spilled ? unspillSurface(spilled, codec) : null;
}

/**
 * Removes pixels from the scratch: what they were the pixels of changed or
 * closed. Pixels a step still reads (`pin`, another photo it merges) go
 * once it is done with them.
 */
export function forgetSpill(spilled: Surface | null | undefined) {
  if (spilled && pins.has(spilled)) forgetWhenRead.add(spilled);
  else forget(spilled);
}

/**
 * Forgets where a step's pixels went on the scratch as the step changes
 * or goes, unless they are the photo's result kept nowhere else: other
 * photos read it till the photo's run ends (`lastResult`), so the result
 * keeps them (forgotten when it is replaced).
 */
export function forgetStepSpill(
  photo: PhotoState,
  entry: { chain: string; spill?: Surface | null } | null | undefined,
) {
  const spill = entry?.spill;
  if (!spill) return;
  const final = photo.final;
  if (
    final?.chain === entry.chain &&
    !final.spill &&
    (!final.surface || isGone(final.surface))
  ) {
    final.spill = spill;
    return;
  }
  forgetSpill(spill);
}

/** Removes `spilled`'s files from the scratch: it is closed, and there is room again. */
function forget(spilled: Surface | null | undefined) {
  if (!spilled) return;
  closed.add(spilled);
  forgetSurfaceSpill(spilled);
  fullSince = null;
}

/** Removes every file a photo has on the scratch (it closes). */
export function forgetSpills(photo: PhotoState) {
  forgetSpill(photo.sourceSpill);
  photo.sourceSpill = null;
  for (const entry of photo.steps.values()) forgetSpill(entry.spill);
  forgetSpill(photo.final?.spill);
}

/* ---------- pins and sweeping ---------- */

/** Pixels being read by work that awaits, with how many readers each has. */
const pins = new Map<Held, number>();
/** Spilled pixels forgotten while a step read them, removed when it is done. */
const forgetWhenRead = new Set<Held>();
/** Pixels no photo may hold any more, closed on the next sweep. */
const retired = new Set<Held>();

export function pin(all: (Held | null | undefined)[]) {
  for (const each of all) {
    if (each) pins.set(each, (pins.get(each) ?? 0) + 1);
  }
}

export function unpin(all: (Held | null | undefined)[]) {
  for (const each of all) {
    if (!each) continue;
    const count = (pins.get(each) ?? 1) - 1;
    if (count > 0) pins.set(each, count);
    else {
      pins.delete(each);
      if (forgetWhenRead.delete(each)) forget(each as Surface);
    }
  }
  scheduleSweep();
}

/** Keeps pixels open while `work` reads them across awaits. */
export async function reading<T>(
  all: (Held | null | undefined)[],
  work: () => Promise<T>,
): Promise<T> {
  pin(all);
  try {
    return await work();
  } finally {
    unpin(all);
  }
}

export function retire(all: (Held | null | undefined)[]) {
  for (const each of all) if (each) retired.add(each);
  scheduleSweep();
}

/** Every surface a photo holds. Passed-through steps share their input's. */
export function held(photo: PhotoState): Set<Surface> {
  const out = new Set<Surface>();
  if (photo.source) out.add(photo.source);
  if (photo.proxy) out.add(photo.proxy);
  for (const entry of [...photo.steps.values(), ...photo.previews.values()]) {
    if (entry.surface) out.add(entry.surface);
    if (entry.board?.surface) out.add(entry.board.surface);
  }
  if (photo.final?.surface) out.add(photo.final.surface);
  return out;
}

const bytesOf = (all: Iterable<Held>) => {
  let total = 0;
  for (const each of all) {
    total += isBitmap(each) ? each.width * each.height * 4 : surfaceBytes(each);
  }
  return total;
};

const close = (each: Held) => {
  if (isBitmap(each)) each.close();
  // Once only: closed again, the pool would give one picture to two.
  else if (!closed.has(each)) {
    closeSurface(each);
    closed.add(each);
  }
};

let sweepScheduled = false;

/*
 * Closing happens in a task of its own. Work hands pixels from one await to
 * the next within microtasks, and pins them before any real wait, so a
 * sweep never runs between getting pixels and pinning them.
 */
export function scheduleSweep() {
  if (sweepScheduled) return;
  sweepScheduled = true;
  setTimeout(sweep, 0);
}

function sweep() {
  sweepScheduled = false;
  trim();
  const live = new Set<Held>();
  for (const photo of photos.values()) {
    for (const surface of held(photo)) live.add(surface);
  }
  for (const asset of assets.values()) {
    if (asset.bitmap) live.add(asset.bitmap);
  }
  for (const each of retired) {
    if (live.has(each) || pins.has(each)) continue;
    close(each);
    retired.delete(each);
  }
}

/* ---------- a lost device ---------- */

/**
 * Every surface on a lost device goes from the photos at once (its
 * pictures are gone): the source is read back from the scratch or decoded
 * again, a step read back or computed again, when next asked. What is on
 * the scratch stays.
 */
export function forgetLost() {
  const gone: Surface[] = [];
  const keep = (surface: Surface | null): Surface | null => {
    if (!surface || !isGone(surface)) return surface;
    gone.push(surface);
    return null;
  };
  for (const photo of photos.values()) {
    photo.source = keep(photo.source);
    photo.proxy = keep(photo.proxy);
    for (const entry of [...photo.steps.values(), ...photo.previews.values()]) {
      entry.surface = keep(entry.surface);
      if (entry.board) entry.board.surface = keep(entry.board.surface);
    }
    if (photo.final) photo.final.surface = keep(photo.final.surface);
  }
  retire(gone);
}

onDeviceLost(forgetLost);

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
 * models, the GPU's tables, the drawings from values and the decoded
 * assets first, then strokes' drawings but the newest two, then photos
 * but their smaller copies, least recently used first, then boards' own
 * pictures so far, then previews, then in-between steps, then the newest
 * strokes' drawings, then photos another photo reads, then the photos'
 * smaller copies. The newest photo's source and result stay. A source's
 * and a step's pixels go to the scratch when there is one.
 */
export function trim() {
  const memoryBudget = budgetNow();
  const all = [...photos.values()];
  const decoded = [...assets.values()].filter((asset) => asset.bitmap);
  // What the photos hold, and what work reads or holds besides (a result
  // let go that a step still reads, `otherPhoto`): pinned, it stays open.
  // Not what only its own write to the scratch keeps open: it was let go
  // for these bytes already, and counted again would send more after it on
  // every sweep till it is written (a chain of twelve 24 MP steps, nine of
  // them at once, for one past the budget).
  let total =
    bytesOf(
      new Set<Held>([
        ...all.flatMap((photo) => [...held(photo)]),
        ...decoded.map((asset) => asset.bitmap as ImageBitmap),
        ...[...pins]
          .filter(([each, readers]) => readers > 1 || !writing.has(each))
          .map(([each]) => each),
      ]),
    ) +
    assetTableBytes() +
    pooledPictureBytes() +
    keptDrawingBytes() +
    strokeDrawingBytes() +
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
  // Then what is kept on the GPU for assets (a LUT's table, a picture):
  // read and put up again when asked.
  total -= letGoAssetTables(total - memoryBudget);
  if (total <= memoryBudget) return;
  // Then what layers and masks drew from their values alone, drawn again
  // when asked (`gpu/paint/kept-drawings.ts`).
  total -= letGoKeptDrawings(total - memoryBudget);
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
    total -= letGoPhoto(photo);
  }
  // A board's own pictures so far go before any step's: without them a
  // board's step is drawn from the board's first again.
  for (const photo of byAge) {
    for (const entry of [...photo.previews.values(), ...photo.steps.values()]) {
      if (total <= memoryBudget) return;
      const surface = entry.board?.surface;
      if (!surface || !entry.board) continue;
      entry.board.surface = null;
      if (held(photo).has(surface)) continue;
      total -= bytesOf([surface]);
      retire([surface]);
    }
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
    const surface = entry.surface;
    if (!surface) continue;
    entry.surface = null;
    // Shared with the source, the result or another step: nothing to gain.
    if (held(photo).has(surface)) {
      entry.surface = surface;
      continue;
    }
    total -= bytesOf([surface]);
    // A step's pixels to the disk; a preview is quicker to compute again.
    if (isStep(entry)) entry.spill = spillOnce(surface, entry.spill);
    retire([surface]);
  }
  // Then the newest strokes' drawings.
  total -= letGoStrokeDrawings(total - memoryBudget);
  // Then photos another photo reads: read back, or a band of their rows
  // read off the scratch, when they are read (80 shots of a merge).
  for (const photo of byAge) {
    if (total <= memoryBudget) return;
    if (photo === newest || !keep.has(photo)) continue;
    total -= letGoPhoto(photo);
  }
  // Last, the photos' smaller copies, made again from the source.
  for (const photo of byAge) {
    if (total <= memoryBudget) return;
    const proxy = photo.proxy;
    if (photo === newest || !proxy) continue;
    photo.proxy = null;
    if (held(photo).has(proxy)) {
      photo.proxy = proxy;
      continue;
    }
    total -= bytesOf([proxy]);
    retire([proxy]);
  }
}

/**
 * Lets a photo's pixels go, to the scratch when there is one, but its
 * smaller copy (`proxy`, a ninth of the source at 24 MP): a preview that
 * reads the photo (a merge of 80 shots) reads that, never the source
 * again. The bytes it held.
 */
function letGoPhoto(photo: PhotoState): number {
  const surfaces = held(photo);
  if (photo.proxy) surfaces.delete(photo.proxy);
  // A result kept till the photo closes (`keep`) stays where it is.
  const kept = photo.keep ? photo.final?.surface : null;
  if (kept) surfaces.delete(kept);
  if (!surfaces.size) return 0;
  const bytes = bytesOf(surfaces);
  spillPhoto(photo, kept);
  photo.source = null;
  for (const entry of [...photo.steps.values(), ...photo.previews.values()]) {
    if (!kept || entry.surface !== kept) entry.surface = null;
    if (entry.board) entry.board.surface = null;
  }
  if (photo.final && !kept) photo.final.surface = null;
  retire([...surfaces]);
  return bytes;
}

const isStep = (entry: { surface: Surface | null }): entry is Entry =>
  'report' in entry;

/**
 * A photo's source, steps and result written to the scratch as it is let
 * go, each surface once (a step that passed its input through shares its
 * pixels) and only when it is not there already (read back since,
 * unchanged).
 */
function spillPhoto(photo: PhotoState, kept?: Surface | null) {
  // What stays on the GPU (`keep`) needs no copy.
  const written = new Set<Surface>(kept ? [kept] : []);
  if (photo.source) {
    written.add(photo.source);
    photo.sourceSpill = spillOnce(photo.source, photo.sourceSpill);
  }
  for (const entry of photo.steps.values()) {
    if (!entry.surface || written.has(entry.surface)) continue;
    written.add(entry.surface);
    entry.spill = spillOnce(entry.surface, entry.spill);
  }
  // A result no step holds any more (its steps changed; a run goes on):
  // other photos read it till that run ends.
  const final = photo.final;
  if (final?.surface && !written.has(final.surface)) {
    final.spill = spillOnce(final.surface, final.spill);
  }
}
