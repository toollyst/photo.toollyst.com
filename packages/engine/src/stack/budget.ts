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
/** RGB floats, what stacking works on. */
const RGB = 12;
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
 * About the most bytes merging `count` photos at `size` holds, counted as
 * when it ran on the CPU: each photo as RGB floats with where it covers,
 * one more read and lined up, the merge (exposure fusion and focus
 * stacking blend in Laplacian pyramids), and the result and its picture
 * on the GPU. On the GPU (`layers/stack/merge-gpu.ts`) it holds less (a
 * shot lined up at a time, each weight one float), so this bounds it.
 */
export function stackBytes(size: Size, count: number, mode: string): number {
  const pyramids = mode === 'hdr' || mode === 'focus';
  const perPixel =
    count * (RGB + 1) +
    RGB +
    FLOATS * 2 +
    (pyramids ? count * 4 + 86 : RGB) +
    FLOATS * 2;
  return perPixel * pixelsOf(size);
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
 * The bytes merging `count` photos at `size` holds and how it spills past
 * `budget` (as `panoramaWork`).
 */
export function stackWork(
  size: Size,
  count: number,
  mode: string,
  budget: number | null,
  free: number | null = null,
): { bytes: number; spill: Spill | null } {
  const bytes = stackBytes(size, count, mode);
  const spill = spillFor('Merging these photos', size, bytes, budget, free);
  return { bytes, spill };
}
