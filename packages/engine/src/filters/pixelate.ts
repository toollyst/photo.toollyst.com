import { hash } from './hash';
import { copyOf, type LevelPicture, type Levels } from './levels';
import { oilPaint } from './stylize';

/*
 * Photoshop's Pixelate filters besides Mosaic: Crystallize (flat cells of
 * one color each), Pointillize (dots of the cells' colors on a background),
 * Mezzotint (dots, lines or strokes of pure color), Facet (clumps of like
 * color) and Fragment (four offset copies averaged). Cells are placed by a
 * grid of the cell size, each jittered by its own hash, so a smaller copy
 * (the preview) shows the same cells. Pure, on RGBA bytes; alpha is kept.
 * Crystallize also takes floats (levels, `levels.ts`), its means unrounded.
 */

type Picture = LevelPicture<Uint8ClampedArray>;

/** The cell points `cells` places: jittered on a grid `cell` pixels apart, x then y. */
export function cellSeeds(width: number, height: number, cell: number) {
  const size = Math.max(2, cell);
  const columns = Math.ceil(width / size) + 1;
  const rows = Math.ceil(height / size) + 1;
  const seeds = new Float32Array(columns * rows * 2);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const k = (j * columns + i) * 2;
      seeds[k] = (i + hash(i, j, 1)) * size;
      seeds[k + 1] = (j + hash(i, j, 2)) * size;
    }
  }
  return { size, columns, rows, seeds };
}

/**
 * Each pixel's nearest cell point (seeds jittered on a grid `cell` pixels
 * apart): its cell (`owner`) and how far it is from the point.
 */
export function cells(width: number, height: number, cell: number) {
  const { size, columns, rows, seeds } = cellSeeds(width, height, cell);
  const owner = new Int32Array(width * height);
  const distance = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const j0 = Math.floor(y / size);
    for (let x = 0; x < width; x++) {
      const i0 = Math.floor(x / size);
      let best = -1;
      let near = Number.POSITIVE_INFINITY;
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        if (j < 0 || j >= rows) continue;
        for (let i = i0 - 1; i <= i0 + 1; i++) {
          if (i < 0 || i >= columns) continue;
          const k = j * columns + i;
          const dx = seeds[k * 2] - x - 0.5;
          const dy = seeds[k * 2 + 1] - y - 0.5;
          const d = dx * dx + dy * dy;
          if (d < near) {
            near = d;
            best = k;
          }
        }
      }
      owner[y * width + x] = best;
      distance[y * width + x] = Math.sqrt(near);
    }
  }
  return { owner, distance, count: columns * rows, size };
}

/** Each cell's mean color, by the pixels it owns. */
function cellColors(p: LevelPicture, owner: Int32Array, count: number) {
  const sums = new Float64Array(count * 4);
  for (let q = 0; q < owner.length; q++) {
    const k = owner[q] * 4;
    sums[k] += p.data[q * 4];
    sums[k + 1] += p.data[q * 4 + 1];
    sums[k + 2] += p.data[q * 4 + 2];
    sums[k + 3]++;
  }
  for (let k = 0; k < count; k++) {
    const n = sums[k * 4 + 3] || 1;
    sums[k * 4] /= n;
    sums[k * 4 + 1] /= n;
    sums[k * 4 + 2] /= n;
  }
  return sums;
}

/** Flat cells about `cell` pixels across, each its pixels' mean color. */
export function crystallize<T extends Levels>(
  p: LevelPicture<T>,
  cell: number,
): T {
  const { owner, count } = cells(p.width, p.height, cell);
  const colors = cellColors(p, owner, count);
  const out = copyOf(p.data);
  for (let q = 0; q < owner.length; q++) {
    const k = owner[q] * 4;
    out[q * 4] = colors[k];
    out[q * 4 + 1] = colors[k + 1];
    out[q * 4 + 2] = colors[k + 2];
  }
  return out;
}

/**
 * Round dots about `cell` pixels across in their cells' colors, on
 * `background` (RGB) between them.
 */
export function pointillize(
  p: Picture,
  cell: number,
  background: readonly [number, number, number],
): Uint8ClampedArray {
  const { owner, distance, count, size } = cells(p.width, p.height, cell);
  const colors = cellColors(p, owner, count);
  const out = Uint8ClampedArray.from(p.data);
  const radius = size * 0.5;
  for (let q = 0; q < owner.length; q++) {
    const k = owner[q] * 4;
    // Soft over the last pixel, so dots are round, not jagged.
    const inside = Math.min(1, Math.max(0, radius - distance[q] + 0.5));
    for (let c = 0; c < 3; c++) {
      out[q * 4 + c] = background[c] + (colors[k + c] - background[c]) * inside;
    }
  }
  return out;
}

export const MEZZOTINTS = ['dots', 'lines', 'strokes'] as const;
export type Mezzotint = (typeof MEZZOTINTS)[number];

/**
 * Each channel full or none, by its value against a random threshold: one
 * for each pixel (dots), each row (lines) or each run along a row of
 * `stroke` pixels (strokes).
 */
export function mezzotint(
  p: Picture,
  kind: Mezzotint,
  stroke = 8,
): Uint8ClampedArray {
  const out = Uint8ClampedArray.from(p.data);
  const run = Math.max(1, Math.round(stroke));
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const q = (y * p.width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const threshold =
          kind === 'dots'
            ? hash(x, y, c + 3)
            : kind === 'lines'
              ? hash(0, y, c + 3)
              : hash(Math.floor(x / run), y, c + 3);
        out[q + c] = p.data[q + c] / 255 > threshold ? 255 : 0;
      }
    }
  }
  return out;
}

/** Clumps of like color, as Facet makes them: a small Kuwahara. */
export const facet = (p: Picture): Uint8ClampedArray => oilPaint(p, 2);

/** Four copies `offset` pixels apart (up, down, left, right), averaged. */
export function fragment(p: Picture, offset: number): Uint8ClampedArray {
  const out = Uint8ClampedArray.from(p.data);
  const d = Math.max(1, Math.round(offset));
  const index = (x: number, y: number) =>
    (Math.min(p.height - 1, Math.max(0, y)) * p.width +
      Math.min(p.width - 1, Math.max(0, x))) *
    4;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const q = (y * p.width + x) * 4;
      const a = index(x - d, y - d);
      const b = index(x + d, y - d);
      const c = index(x - d, y + d);
      const e = index(x + d, y + d);
      for (let k = 0; k < 3; k++) {
        out[q + k] =
          (p.data[a + k] + p.data[b + k] + p.data[c + k] + p.data[e + k]) / 4;
      }
    }
  }
  return out;
}
