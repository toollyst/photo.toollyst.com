import { halvesFirst } from '../core/resample-filter';
import { PILE_BYTES } from './band-rows';
import { FILL_BYTES_A_PIXEL } from './fill-edges';
import type { PanoramaPlan } from './panorama';
import { stitchSize } from './panorama';

/*
 * How much memory Panorama and Merge photos hold while the GPU engine
 * works them out (Panorama's solvers run on the CPU over every shot at
 * once, in floats: 16 bytes a pixel, `layers/panorama/gpu.ts`; Merge
 * photos on the GPU, `layers/stack/gpu.ts`), and the size they are made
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

/**
 * About the most bytes a panorama of `shots` holds while it is made at
 * `out` (before any crop): every shot as floats and the largest once more
 * on the GPU while it is sized, the stitched panorama and its picture on
 * the GPU, two more copies while its edge is warped, and what the
 * content-aware fill holds while its edges are filled.
 */
export function panoramaBytes(
  shots: Size[],
  out: Size,
  { warp = false, fill = false }: { warp?: boolean; fill?: boolean } = {},
): number {
  const each = shots.map(pixelsOf);
  const perOut =
    FLOATS * 2 + (warp ? FLOATS * 2 : 0) + (fill ? FILL_BYTES_A_PIXEL : 0);
  return (
    FLOATS * each.reduce((a, b) => a + b, 0) +
    FLOATS * Math.max(0, ...each) +
    perOut * pixelsOf(out)
  );
}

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

/** The most a level and those above it add to a level: a third of it (each a quarter of the last). */
const PYRAMID = 4 / 3;

/**
 * The bytes merging `shots` (the first the result's size, `size`) holds
 * on the GPU (`layers/stack/merge-gpu.ts`), as it allocates them: the
 * shots and the result; and at most meanwhile, a shot sized to the result
 * when it is used (`sizingOf`); the per-pixel modes their stack, the
 * median a pile (`PILE_BYTES`) and a band of each shot sized; exposure
 * fusion a weight, its total, a shot lined up and the pyramids it is
 * blended in (four shots, their sharpness and weights at once in focus
 * stacking).
 */
export function stackBytes(size: Size, shots: Size[], mode: string): number {
  const px = pixelsOf(size);
  const held = FLOATS * (shots.reduce((sum, s) => sum + pixelsOf(s), 0) + px);
  const sizings = shots.map((shot) => sizingOf(size, shot));
  const sizing = Math.max(0, ...sizings.map(({ bytes }) => bytes));
  // A weight, its level halved, the total and the weight over it.
  const weight = 4 * (PYRAMID + 2);
  // The blend's levels, a shot's halved, and a shot lined up.
  const blend = FLOATS * (PYRAMID + (PYRAMID - 1) + 1);
  let work: number;
  if (mode === 'median') {
    const pile = Math.min(PILE_BYTES, shots.length * FLOATS * px);
    // A band's rows of a shot, sized from the rows across it reads.
    const rows = Math.max(
      1,
      Math.floor(pile / (shots.length * FLOATS * size.width)),
    );
    const band = 2 * FLOATS * size.width * rows;
    // A sizer keeps its shot halved meanwhile.
    const halved = sizings.reduce((sum, { halved }) => sum + halved, 0);
    work = pile + band + halved;
  } else if (mode === 'focus') {
    // Four shots sized at once, their sharpness and a box of it.
    work = 4 * sizing + FLOATS * 2 * px + 4 * weight * px + blend * px;
  } else if (mode === 'hdr') {
    work = sizing + (weight + blend) * px;
  } else {
    work = sizing + FLOATS * px;
  }
  return held + work;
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
): Spill | null {
  if (budget === null || bytes <= budget) return null;
  const limit = Math.max(1, Math.floor(budget * SPILL_SHARE));
  const disk = Math.max(0, bytes - limit);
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
 * the bytes making it holds, and how it spills past `budget` (null: in
 * memory; `free`: the scratch's free bytes, null without one). Throws
 * when the disk has no room for what spills.
 */
export function panoramaWork(
  plan: PanoramaPlan,
  budget: number | null,
  options: { warp?: boolean; fill?: boolean } = {},
  free: number | null = null,
): Size & { bytes: number; spill: Spill | null } {
  const size = stitchSize(plan);
  const shots = plan.sizes.map(({ width, height }) => ({
    width: Math.round(width),
    height: Math.round(height),
  }));
  const bytes = panoramaBytes(shots, size, options);
  const spill = spillFor('This panorama', size, bytes, budget, free);
  return { ...size, bytes, spill };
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
): { bytes: number; spill: Spill | null } {
  const bytes = stackBytes(size, shots, mode);
  const spill = spillFor('Merging these photos', size, bytes, budget, free);
  return { bytes, spill };
}
