/*
 * What the fill's kernels are made of (`patch-match-parallel.ts`,
 * `fill-match.ts`): fixed point, the grids they read and write, and how
 * one is described. Every value is a whole number that fits 32 bits, so
 * the GPU's kernels (`render/gpu/patch-match.ts`, `fill-match.ts`) give
 * the CPU's to the bit.
 */

/** Fixed point: this many to a unit (0–1). */
export const FIXED = 65536;
/** Values are held to ± this many units (white is 1). */
export const FIXED_MOST = 63;
/** A value (0–1 floats) in fixed point. */
export function quantize(v: number): number {
  return Math.floor(
    Math.min(FIXED_MOST, Math.max(-FIXED_MOST, v)) * FIXED + 0.5,
  );
}

/** ⌊a / b⌋ of whole numbers, b > 0 (WGSL's i32 division truncates). */
export function floorDiv(a: number, b: number): number {
  let q = Math.trunc(a / b);
  if (q * b > a) q -= 1;
  return q;
}

/** a / n rounded to the nearest, halves up; n > 0. */
export function roundDiv(a: number, n: number): number {
  return floorDiv(2 * a + n, 2 * n);
}

/**
 * The weighted mean of fixed-point values whose weighted sums come in two
 * parts, Σ w·(v >> 12) and Σ w·(v & 4095), over Σ w: rounded to the
 * nearest, in whole numbers that fit 32 bits.
 */
export function weightedMean(
  high: number,
  low: number,
  weight: number,
): number {
  const a = floorDiv(high, weight);
  const rest = (high - a * weight) * 4096 + low;
  return a * 4096 + Math.floor((2 * rest + weight) / (2 * weight));
}

/**
 * What kernels read and write: a level's picture (`channels` 4, RGBA
 * floats; `fixed` its values in fixed point when kept beside them), a
 * level's flags or marks (1, a u32), a field (2: a match and its cost), or
 * a list (1, height 1: the histogram, the spread, the weights).
 */
export type Grid = {
  width: number;
  height: number;
  channels: 1 | 2 | 4;
  data: Float32Array | Uint32Array;
  fixed?: Int32Array;
};

/** Value `i` of a picture (pixel × 4 + channel), in fixed point. */
export function fixedAt(grid: Grid, i: number): number {
  return grid.fixed ? grid.fixed[i] : quantize(grid.data[i]);
}

export const u32At = (grid: Grid, x: number, y: number) =>
  grid.data[(y * grid.width + x) * grid.channels];

export type U = Record<string, number>;
export type IO = Record<string, Grid>;

/** Writes a picture's pixel from fixed point. */
export function storeFixed(grid: Grid, i: number, q: number[]) {
  for (let c = 0; c < 4; c++) grid.data[i * 4 + c] = q[c] / FIXED;
}

/** A mark's bit: in the hole. */
export const HOLE = 4;

/** Copies pixel `from` of `source` to pixel `to` of a picture as it is. */
export function storeAsIs(grid: Grid, to: number, source: Grid, from: number) {
  for (let c = 0; c < 4; c++) {
    grid.data[to * 4 + c] = source.data[from * 4 + c];
  }
}

/** One thread of a kernel: (x, y) its place, as WGSL's `global_invocation_id`. */
export type Kernel = (x: number, y: number, io: IO, u: U) => void;

export type KernelSpec = {
  /** Its uniforms, u32, in order. */
  uniforms: readonly string[];
  /** What it reads, then what it writes, in binding order after the uniforms. */
  reads: readonly string[];
  writes: readonly string[];
  thread: Kernel;
};
