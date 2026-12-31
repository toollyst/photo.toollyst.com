import { halvesFirst } from '../core/pixels/resample-filter';
import { matchBytes } from '../retouch/fill-match';
import { PILE_BYTES, ROW_FLOATS } from './band-rows';
import { stretchTableBytes } from './boundary-warp';
import {
  FILL_BYTES_A_PIXEL,
  FILL_CUT,
  type FillCut,
  fillCores,
  fillPieces,
} from './fill-edges';
import type { PanoramaPlan } from './panorama';
import { stitchSize } from './panorama';
import { halfOf, levelsFor } from './pyramid';

/*
 * How much memory Panorama and Merge photos hold while the GPU engine
 * works them out (`layers/panorama/gpu.ts`, `layers/stack/gpu.ts`: floats,
 * 16 bytes a pixel), and the size they are made
 * at: always their own, never shrunk to a canvas or a texture
 * (high-bit-pipeline.md §3: Photoshop is the floor). Within the engine's
 * memory budget (70 % of RAM, `render/memory-budget.ts`) they are made in
 * memory; past it, a band at a time (`stack/spilled.ts`,
 * `render/gpu/bands.ts`):
 * half the budget in memory, the rest on the disk's scratch, read back
 * when needed (RT-154). The budget bounds the memory, never what can be
 * made: only a disk without room for the rest says no, before anything
 * starts. Pure.
 */

type Size = { width: number; height: number };

/** RGBA floats. */
const FLOATS = 16;
/** The share of the budget work past it keeps in memory: the rest is for the cache and the GPU's pictures. */
export const SPILL_SHARE = 0.5;

const pixelsOf = ({ width, height }: Size) => width * height;

/** What a panorama does past stitching it. */
type PanoramaOptions = {
  warp?: boolean;
  fill?: boolean;
  /** Past one texture a side: its edge is warped on the CPU, in levels. */
  cpu?: boolean;
  /** Past the budget: the stitched panorama is on the disk while a piece of it is filled. */
  spilled?: boolean;
  /** How a fill is divided (`FILL_CUT`): less for tests. */
  cut?: FillCut;
};

/** The bytes a panorama holds while it does each thing in turn; 0 for what it doesn't. */
export type PanoramaParts = { stitch: number; warp: number; fill: number };

/**
 * About the most bytes a panorama of `shots` holds at `out` (before any
 * crop) while it does each thing: stitched, every shot as floats and the
 * largest once more while it is sized, the stitched panorama and as much
 * again for its sums; its edge warped, the picture before and after and
 * where each line reads from, on the GPU and as it is put up; its edges
 * filled, what the content-aware fill holds of the area it fills, which
 * past `FILL_CUT` is a piece beside the picture (`spilled`, a piece
 * alone), and once they are all in the picture and what bringing them to
 * what is round them takes. The shots are let go once it is stitched. (On the CPU, `cpu`, the warp's copies are counted beside
 * all of that.)
 */
export function panoramaParts(
  shots: Size[],
  out: Size,
  {
    warp = false,
    fill = false,
    cpu = false,
    spilled = false,
    cut = FILL_CUT,
  }: PanoramaOptions = {},
): PanoramaParts {
  const each = shots.map(pixelsOf);
  const picture = FLOATS * pixelsOf(out);
  const stitch =
    FLOATS * each.reduce((a, b) => a + b, 0) +
    FLOATS * Math.max(0, ...each) +
    picture * 2;
  if (cpu)
    return { stitch: stitch + (warp ? picture * 2 : 0), warp: 0, fill: 0 };
  const table = Math.max(
    stretchTableBytes(out.width, out.height),
    stretchTableBytes(out.height, out.width),
  );
  const cores = fillCores(out, cut);
  const areas = fillPieces(
    out,
    cores.map(() => 1),
    cut,
  ).map(({ around }) => pixelsOf(around));
  return {
    stitch,
    warp: warp ? picture * 2 + table * 2 : 0,
    fill: fill
      ? Math.max(
          FILL_BYTES_A_PIXEL * Math.max(...areas) +
            (cores.length > 1 && !spilled ? picture : 0),
          cores.length > 1
            ? picture + matchBytes(out.width, out.height, cut.whole)
            : 0,
        )
      : 0,
  };
}

/** The most bytes a panorama holds at once (`panoramaParts`). */
export const panoramaBytes = (
  shots: Size[],
  out: Size,
  options: PanoramaOptions = {},
): number => Math.max(...Object.values(panoramaParts(shots, out, options)));

/**
 * Sizing a shot (`shot`) to the result (`out`), as the GPU does
 * (`render/gpu/resample-filter.ts`): the pixels of the shot halved first
 * where it shrinks far (none when it is not), kept while it is sized, and
 * the most bytes it holds at once (the last two halves, or the halved
 * shot, its rows across and the sized picture). None for a shot of the
 * result's size.
 */
function sizingOf(out: Size, shot: Size): { halved: number; bytes: number } {
  if (shot.width === out.width && shot.height === out.height) {
    return { halved: 0, bytes: 0 };
  }
  let { width, height } = shot;
  let halved = 0;
  let most = 0;
  while (halvesFirst(width, height, out.width, out.height)) {
    width = Math.max(1, Math.floor(width / 2));
    height = Math.max(1, Math.floor(height / 2));
    most = Math.max(most, halved + width * height);
    halved = width * height;
  }
  return {
    halved: FLOATS * halved,
    bytes: FLOATS * Math.max(most, halved + out.width * height + pixelsOf(out)),
  };
}

/** The pixels of a pyramid's levels of `size` (`stack/pyramid.ts`: the GPU blend's too), all of them. */
function pyramidPixels({ width, height }: Size): number {
  let sum = 0;
  let w = width;
  let h = height;
  for (let i = 0; i < levelsFor(width, height); i++) {
    sum += w * h;
    w = halfOf(w);
    h = halfOf(h);
  }
  return sum;
}

/** How many shots' pyramids the blends add at a time, in one pass a level. */
export const BLENDED_AT_ONCE = 4;

/** A pass's uniform and the colors it notes, at most. */
const PASS_BYTES = 4096;

/**
 * The bytes merging `shots` (the first the result's size, `size`) holds
 * on the GPU (`layers/stack/merge-gpu.ts`), as it allocates them: the
 * shots, the result and each shot's warp table (on the GPU and in
 * memory); and at most meanwhile, a shot sized to the result when it is
 * used (`sizingOf`) and a grid written over itself once more (a pass
 * writes a new one, then lets the old go); the per-pixel modes their stack, the median a pile
 * (`PILE_BYTES`) and a band of each shot sized; exposure fusion the
 * weights' total, shots lined up with their weights and the pyramids
 * they are blended in (`BLENDED_AT_ONCE`), their levels halved and the
 * blend's (four shots, their
 * sharpness and a box of it at once in focus stacking).
 */
export function stackBytes(
  size: Size,
  shots: Size[],
  mode: string,
  {
    layers = 256,
    kept = false,
  }: {
    /** The layers a texture array has on the GPU (WebGPU's least). */
    layers?: number;
    /** Focus stacking keeps each group's sharpness from the first pass to the second (`stackWork`). */
    kept?: boolean;
  } = {},
): number {
  const px = pixelsOf(size);
  const held = FLOATS * (shots.reduce((sum, s) => sum + pixelsOf(s), 0) + px);
  const tables = 2 * shots.length * size.height * ROW_FLOATS * 4;
  const sizings = shots.map((shot) => sizingOf(size, shot));
  const sizing = Math.max(0, ...sizings.map(({ bytes }) => bytes));
  /** A grid of `bytes` a pixel written over itself: once more meanwhile. */
  const over = (bytes: number) => bytes * px;
  // The weights' total, shots lined up with their weights and their
  // levels halved (`BLENDED_AT_ONCE` at a time), and the blend's.
  const levels = pyramidPixels(size);
  const blend = 4 * px + FLOATS * (BLENDED_AT_ONCE + 1) * levels;
  let work: number;
  if (mode === 'median') {
    // A band's rows of the pile (`render/gpu/bands.ts`'s `pileOf`): its
    // shots in an array's layers, those past them further down it.
    const count = shots.length;
    const rows = Math.max(
      1,
      Math.min(
        size.height,
        Math.floor(PILE_BYTES / (count * FLOATS * size.width)),
      ),
    );
    const across = Math.min(count, layers);
    const pile =
      FLOATS * size.width * rows * Math.ceil(count / across) * across;
    // Meanwhile a band of rows a shot is lined up into apart, of a shot
    // sized and of the result.
    const band = 3 * FLOATS * size.width * rows;
    // A sizer keeps its shot halved meanwhile.
    const halved = sizings.reduce((sum, { halved }) => sum + halved, 0);
    work = pile + band + halved;
  } else if (mode === 'focus') {
    // Four shots sized at once, their tables together, their sharpness
    // and a box of it; kept, every other group's sharpness too.
    const group = 4 * size.height * ROW_FLOATS * 4;
    const others = kept ? Math.ceil(shots.length / 4) - 1 : 0;
    work =
      4 * sizing + group + FLOATS * (2 + others) * px + blend + over(FLOATS);
  } else if (mode === 'hdr') {
    work = sizing + blend + over(FLOATS);
  } else {
    work = sizing + FLOATS * px + over(FLOATS);
  }
  return held + tables + work + PASS_BYTES;
}

/** Bytes as people read them: GB from one, else MB. */
export const sizeText = (bytes: number) =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(bytes < 1e10 ? 1 : 0)} GB`
    : `${Math.max(1, Math.round(bytes / 1e6))} MB`;

/** How work past the memory budget is made: the bytes it keeps in memory, and about what goes to the disk. */
export type Spill = { limit: number; disk: number };

/**
 * Null when `bytes` fit in `budget` (or there is no budget): the work is
 * made in memory. Past it, how it spills: half the budget in memory and
 * the rest on the disk's scratch, which has `free` bytes free (null: no
 * scratch). Throws, saying what would be made and what it needs on the
 * disk, when the disk has no room for it.
 */
export function spillFor(
  what: string,
  size: Size,
  bytes: number,
  budget: number | null,
  free: number | null,
  /** Of `bytes`, what is read where it is kept and never goes to the disk again. */
  inPlace = 0,
): Spill | null {
  if (budget === null || bytes <= budget) return null;
  const limit = Math.max(1, Math.floor(budget * SPILL_SHARE));
  const disk = Math.max(0, bytes - inPlace - limit);
  const made = `${what} at ${size.width} × ${size.height} px`;
  if (free === null) {
    throw new Error(
      `${made} needs about ${sizeText(bytes)} of memory, more than the ${sizeText(budget)} the engine may use, and there is no scratch disk to hold the rest.`,
    );
  }
  if (disk > free) {
    throw new Error(
      `${made} needs about ${sizeText(disk)} on disk, and ${sizeText(free)} is free. Free up disk space, or use fewer or smaller photos.`,
    );
  }
  return { limit, disk };
}

/** What a disk that filled up while the work went on says. */
export const outOfDiskText = (what: string, size: Size) =>
  `${what} at ${size.width} × ${size.height} px ran out of room on the disk. Free up disk space, or use fewer or smaller photos.`;

/**
 * The size a panorama planned at full size (`plan`) is made at, its own,
 * the bytes making it in memory holds at most, how it spills past
 * `budget` (null: in memory; `free`: the scratch's
 * free bytes, null without one), and what each thing it does holds that
 * way. Throws when the disk has no room for what spills.
 */
export function panoramaWork(
  plan: PanoramaPlan,
  budget: number | null,
  options: PanoramaOptions = {},
  free: number | null = null,
): Size & { bytes: number; parts: PanoramaParts; spill: Spill | null } {
  const size = stitchSize(plan);
  const shots = plan.sizes.map(({ width, height }) => ({
    width: Math.round(width),
    height: Math.round(height),
  }));
  const bytes = panoramaBytes(shots, size, options);
  const spill = spillFor('This panorama', size, bytes, budget, free);
  const parts = panoramaParts(shots, size, { ...options, spilled: !!spill });
  return { ...size, bytes, parts, spill };
}

/**
 * The bytes merging `shots` (the first at `size`) holds and how it
 * spills past `budget` (as `panoramaWork`).
 */
export function stackWork(
  size: Size,
  shots: Size[],
  mode: string,
  budget: number | null,
  free: number | null = null,
  /** Those of `shots` the engine keeps nowhere (made for the merge): they go to the disk too. */
  made: readonly Size[] = [],
): { bytes: number; spill: Spill | null; kept: boolean } {
  // Focus stacking keeps each group's sharpness for its second pass when
  // that fits; else it works it out again.
  if (mode === 'focus') {
    const bytes = stackBytes(size, shots, mode, { kept: true });
    if (budget === null || bytes <= budget) {
      return { bytes, spill: null, kept: true };
    }
  }
  const bytes = stackBytes(size, shots, mode);
  // Past the budget the other shots of its size are read a band of rows
  // at a time where the engine keeps them (`render/gpu/other-photo.ts`):
  // on the scratch already, or let go there with their photos, never
  // copied to it again.
  const inPlace =
    FLOATS *
    shots
      .slice(1)
      .filter(
        (shot) =>
          shot.width === size.width &&
          shot.height === size.height &&
          !made.includes(shot),
      )
      .reduce((sum, shot) => sum + pixelsOf(shot), 0);
  const spill = spillFor(
    'Merging these photos',
    size,
    bytes,
    budget,
    free,
    inPlace,
  );
  return { bytes, spill, kept: false };
}
