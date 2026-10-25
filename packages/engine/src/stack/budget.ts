import type { PanoramaPlan } from './panorama';
import { stitchSize } from './panorama';

/*
 * How much memory Panorama and Merge photos hold while the GPU engine
 * works them out (their solvers run on the CPU over every shot at once, in
 * floats: 16 bytes a pixel, `layers/panorama/gpu.ts`, `layers/stack/gpu.ts`),
 * and the size they are made at: always their own, never shrunk to a
 * canvas or a texture (high-bit-pipeline.md §3: Photoshop is the floor).
 * When it would pass the engine's memory budget (70 % of RAM,
 * `render/memory-budget.ts`) the layer says so before it starts. Pure.
 */

type Size = { width: number; height: number };

/** RGBA floats. */
const FLOATS = 16;
/** RGB floats, what stacking works on. */
const RGB = 12;

const pixelsOf = ({ width, height }: Size) => width * height;

/**
 * About the most bytes a panorama of `shots` holds while it is made at
 * `out` (before any crop): every shot as floats and the largest once more
 * on the GPU while it is sized, the stitched panorama and its picture on
 * the GPU, two more copies while its edge is warped, and the content-aware
 * fill's own copies while its edges are filled.
 */
export function panoramaBytes(
  shots: Size[],
  out: Size,
  { warp = false, fill = false }: { warp?: boolean; fill?: boolean } = {},
): number {
  const each = shots.map(pixelsOf);
  const perOut = FLOATS * 2 + (warp ? FLOATS * 2 : 0) + (fill ? FLOATS * 3 : 0);
  return (
    FLOATS * each.reduce((a, b) => a + b, 0) +
    FLOATS * Math.max(0, ...each) +
    perOut * pixelsOf(out)
  );
}

/**
 * About the most bytes merging `count` photos at `size` holds: each photo
 * as RGB floats with where it covers, one more read and lined up, the
 * merge (exposure fusion and focus stacking blend in Laplacian pyramids),
 * and the result and its picture on the GPU.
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

const gigabytes = (bytes: number) =>
  `${(bytes / 1e9).toFixed(bytes < 1e10 ? 1 : 0)} GB`;

/**
 * Throws, saying what would be made and how much it needs, unless `bytes`
 * fit in `budget` (the engine's memory budget; no check without one).
 */
export function checkFits(
  what: string,
  size: Size,
  bytes: number,
  budget: number | null,
) {
  if (budget === null || bytes <= budget) return;
  throw new Error(
    `${what} at ${size.width} × ${size.height} px needs about ${gigabytes(bytes)} of memory to make, more than the ${gigabytes(budget)} the engine may use. Use fewer or smaller photos, or crop them first.`,
  );
}

/**
 * The size a panorama planned at full size (`plan`) is made at, its own,
 * and the bytes making it holds; throws when that passes `budget`.
 */
export function panoramaWork(
  plan: PanoramaPlan,
  budget: number | null,
  options: { warp?: boolean; fill?: boolean } = {},
): Size & { bytes: number } {
  const size = stitchSize(plan);
  const shots = plan.sizes.map(({ width, height }) => ({
    width: Math.round(width),
    height: Math.round(height),
  }));
  const bytes = panoramaBytes(shots, size, options);
  checkFits('This panorama', size, bytes, budget);
  return { ...size, bytes };
}

/** The bytes merging `count` photos at `size` holds; throws when that passes `budget`. */
export function stackWork(
  size: Size,
  count: number,
  mode: string,
  budget: number | null,
): number {
  const bytes = stackBytes(size, count, mode);
  checkFits('Merging these photos', size, bytes, budget);
  return bytes;
}
