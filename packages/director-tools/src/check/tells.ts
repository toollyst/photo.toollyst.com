// Where a picture was touched, read from the picture alone, as a sharp-eyed
// viewer would find it: a part whose noise is not the camera's noise at
// that brightness, a part quieter than its neighbours of its kind, a part
// where the JPEG grid every other part carries is gone or out of step. A
// retouch passes when none is found. Pure.

import type { Pixels } from '@photo/engine';

import { detailMatch } from './detail';
import { deviationOf, flatness, residual } from './noise';
import { type QualityRegion, regionsOf } from './regions';
import { lightness, median } from './scales';

/** The side of the blocks judged, in pixels: four of the JPEG grid's. */
const BLOCK = 32;
/** The JPEG grid's cell. */
const GRID = 8;
/** The least share of a block's pixels that are flat for its noise to be read. */
const FLAT_LEAST = 0.25;
/** Noise outside this share of its neighbours' (either way) is not theirs. */
const NOISE_OFF = 2;
/** Neighbours of a brightness within this of a block's are compared with it. */
const SAME_LIGHT = 0.15;
/** A picture has a grid when its edges on the grid are this much stronger than off it. */
const GRID_LEAST = 0.06;
/** A window has lost it when its own is under this share of the picture’s. */
const GRID_LOST = 0.5;

export type Tell = 'noise' | 'detail' | 'grid';

export type Tells = {
  /** Where it was touched, each with what gives it away and how much (the largest of its tells, %), the biggest first. */
  places: (QualityRegion & { by: Tell[] })[];
  /** The JPEG grid the picture carries: where its lines fall (0–7 across and down) and how much stronger its edges are. Null when it has none. */
  grid: { x: number; y: number; strength: number } | null;
};

/** How much stronger the steps across columns (or rows) at each of the 8 phases are than the mean, over a part. */
function gridSteps(
  light: Float32Array,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  down: boolean,
): number[] {
  const sums = new Array(GRID).fill(0);
  const counts = new Array(GRID).fill(0);
  for (let y = Math.max(1, y0); y < y1; y++) {
    for (let x = Math.max(1, x0); x < x1; x++) {
      const p = y * width + x;
      const step = Math.abs(light[p] - light[down ? p - width : p - 1]);
      const phase = (down ? y : x) % GRID;
      sums[phase] += step;
      counts[phase] += 1;
    }
  }
  const means = sums.map((s, i) => (counts[i] ? s / counts[i] : 0));
  const all = means.reduce((a, b) => a + b, 0) / GRID;
  return means.map((m) => (all > 0 ? m / all - 1 : 0));
}

const bestPhase = (steps: number[]) =>
  steps.reduce((best, v, i) => (v > steps[best] ? i : best), 0);

/**
 * Where `picture` was touched, without the picture before: blocks of 32 px
 * whose noise is more than twice or under half that of the blocks around
 * them of a like brightness; parts whose detail is over 40 % under that of
 * their neighbours of their kind (`detailMatch` with no part, `kinds`
 * passed on); and, when the picture carries a JPEG grid, 64 px windows
 * where under half of it shows (gone, or falling elsewhere). Touching
 * places are joined; each says which tells it has.
 */
export function findTells(
  picture: Pixels,
  options: { kinds?: Uint16Array } = {},
): Tells {
  const { width, height } = picture;
  const light = lightness(picture);
  const columns = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  const n = columns * rows;
  const flags: Record<Tell, Float32Array> = {
    noise: new Float32Array(n),
    detail: new Float32Array(n),
    grid: new Float32Array(n),
  };
  // Noise per block, from its flat pixels.
  const { structure, flat } = flatness(light, width, height);
  const res = residual(light, width, height);
  const noise = new Float32Array(n).fill(-1);
  const bright = new Float32Array(n);
  for (let b = 0; b < n; b++) {
    const bx = (b % columns) * BLOCK;
    const by = Math.floor(b / columns) * BLOCK;
    const values: number[] = [];
    let total = 0;
    let many = 0;
    for (let y = Math.max(1, by); y < Math.min(height - 1, by + BLOCK); y++) {
      for (let x = Math.max(1, bx); x < Math.min(width - 1, bx + BLOCK); x++) {
        const p = y * width + x;
        total += light[p];
        many += 1;
        if (structure[p] <= flat) values.push(res[p]);
      }
    }
    bright[b] = many ? total / many : 0;
    if (many && values.length >= FLAT_LEAST * many)
      noise[b] = deviationOf(values);
  }
  const span = 4;
  for (let b = 0; b < n; b++) {
    if (noise[b] < 0) continue;
    const bx = b % columns;
    const by = Math.floor(b / columns);
    const list: number[] = [];
    for (let y = by - span; y <= by + span; y++) {
      for (let x = bx - span; x <= bx + span; x++) {
        if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
        if (Math.abs(x - bx) <= 1 && Math.abs(y - by) <= 1) continue;
        const o = y * columns + x;
        if (noise[o] >= 0 && Math.abs(bright[o] - bright[b]) <= SAME_LIGHT) {
          list.push(noise[o]);
        }
      }
    }
    const expected = median(list);
    // Next to no noise anywhere around: a clean render, nothing to keep.
    if (list.length < 4 || expected < 0.5 / 255) continue;
    const share = noise[b] / expected;
    if (share < 1 / NOISE_OFF) flags.noise[b] = (1 - share) * 100;
    else if (share > NOISE_OFF)
      flags.noise[b] = Math.min(999, (share - 1) * 100);
  }
  // Detail: the weak parts, on these blocks.
  const detail = detailMatch(picture, { kinds: options.kinds });
  for (const { area, amount } of [...detail.fine.weak, ...detail.middle.weak]) {
    const x0 = Math.floor((area.x * width) / BLOCK);
    const y0 = Math.floor((area.y * height) / BLOCK);
    const x1 = Math.ceil(((area.x + area.width) * width) / BLOCK);
    const y1 = Math.ceil(((area.y + area.height) * height) / BLOCK);
    for (let y = y0; y < Math.min(rows, y1); y++) {
      for (let x = x0; x < Math.min(columns, x1); x++) {
        const b = y * columns + x;
        flags.detail[b] = Math.max(flags.detail[b], amount);
      }
    }
  }
  // The JPEG grid: the picture's, then each block's at its phase.
  const across = gridSteps(light, width, 0, 0, width, height, false);
  const down = gridSteps(light, width, 0, 0, width, height, true);
  const px = bestPhase(across);
  const py = bestPhase(down);
  const strength = Math.min(across[px], down[py]);
  const grid =
    strength >= GRID_LEAST
      ? { x: px, y: py, strength: Math.round(strength * 100) / 100 }
      : null;
  if (grid) {
    // Judged in windows of two blocks by two (eight grid cells across: one
    // block's few lines say too little), a block at a time; a window that
    // lost it marks its blocks.
    for (let b = 0; b < n; b++) {
      const x0 = (b % columns) * BLOCK;
      const y0 = Math.floor(b / columns) * BLOCK;
      const x1 = Math.min(width, x0 + 2 * BLOCK);
      const y1 = Math.min(height, y0 + 2 * BLOCK);
      if (x1 - x0 < BLOCK * 1.5 || y1 - y0 < BLOCK * 1.5) continue;
      const a = gridSteps(light, width, x0, y0, x1, y1, false);
      const d = gridSteps(light, width, x0, y0, x1, y1, true);
      const own = (a[px] + d[py]) / 2;
      if (own >= strength * GRID_LOST) continue;
      const lost = Math.max(1, (1 - Math.max(0, own) / strength) * 100);
      for (const o of [b, b + 1, b + columns, b + columns + 1]) {
        if (o < n) flags.grid[o] = Math.max(flags.grid[o], lost);
      }
    }
  }
  const any = new Float32Array(n);
  for (let b = 0; b < n; b++) {
    any[b] = Math.max(flags.noise[b], flags.detail[b], flags.grid[b]);
  }
  const places = regionsOf(any, columns, rows, BLOCK, width, height, 1).map(
    (place) => {
      const x0 = Math.round((place.area.x * width) / BLOCK);
      const y0 = Math.round((place.area.y * height) / BLOCK);
      const x1 = Math.round(
        ((place.area.x + place.area.width) * width) / BLOCK,
      );
      const y1 = Math.round(
        ((place.area.y + place.area.height) * height) / BLOCK,
      );
      const by = (Object.keys(flags) as Tell[]).filter((tell) => {
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            if (flags[tell][y * columns + x] > 0) return true;
          }
        }
        return false;
      });
      return { ...place, by };
    },
  );
  return { places, grid };
}
