import { boxBlur } from '../core/pixels/box-blur';
import { mapped } from '../core/pixels/mapped';
import type { Steps } from '../selection/edging/plane';
import { SQUARE } from '../selection/edging/plane';
import { distanceToShape } from '../style/alpha';
import type { LiquifyField } from './field';
import type { ReadBox } from './read';

/*
 * Where it isn't clear what of a picture is a person and what is behind
 * them: their mask fades over many pixels with no edge there and the same color
 * on both sides, as over a white arm before a white wall. Moved alone, they would tear along a line
 * of nothing. There all of the picture bends with them instead, less and
 * less as less of it is them, and that goes over into what is told apart
 * around it. Pure.
 */

export type Unsure = {
  /** Pixels a cell, and how many cells. */
  cell: number;
  across: number;
  down: number;
  /** How much of each cell bends with all that is there, 0–1. */
  share: Float32Array;
  /** How far what is there goes along with the person, 0–1. */
  along: Float32Array;
  /** The pixels any of it is on. */
  box: ReadBox;
};

/** A cell is so when this much of it is neither one nor the other, */
const PARTLY = [26, 230] as const;
const MOSTLY = 0.7;
/** and all round it as far as this many times what an edge is soft. */
const WIDE = 0.7;
/** What is told apart begins so many times as far from it, and is all there is so many: along an arm it fades here and there. */
const GOES_OVER = [3, 7] as const;

const rise = (from: number, to: number, n: number) => {
  const t = Math.min(1, Math.max(0, (n - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Of each cell, the least of those within `reach` of it along a row or a column. */
function leastRound(
  of: Uint8Array,
  count: number,
  length: number,
  step: number,
  line: number,
  reach: number,
): Uint8Array {
  const out = new Uint8Array(of.length);
  for (let j = 0; j < count; j++) {
    // How many in a row up to here are so.
    let run = 0;
    for (let i = 0; i < length; i++) {
      run = of[j * line + i * step] ? run + 1 : 0;
      // The picture's own edge ends nothing.
      if (run && run === i + 1) run += reach;
      if (run > 2 * reach) out[j * line + (i - reach) * step] = 1;
      if (i === length - 1 && run) {
        for (let k = Math.max(0, i - reach + 1); k <= i; k++) {
          if (run - (i - k) > reach) out[j * line + k * step] = 1;
        }
      }
    }
  }
  return out;
}

/** Two sides as much as this apart, 0–255, have an edge between them, however soft: hair before a wall. */
const APART = 60;
/** And how much of them is the person tells so much of their light, 0–1. */
const TOLD = 0.3;
/** It isn't clear on a stretch of a mask where so much of it is so. */
const MOST = 0.6;
/** What is summed up of the pixels that are neither: how many, how much of them is the person, that squared, their light, and the two together. */
const SUMS = 12;

/** Whether what is them and what is behind them, round each cell so, look alike there; those that don't are taken off. */
function* alikeOnly(
  wide: Uint8Array,
  {
    pixels,
    mask,
    width,
    height,
    cell,
  }: {
    pixels: Uint8ClampedArray;
    mask: ArrayLike<number>;
    width: number;
    height: number;
    cell: number;
  },
  across: number,
  /** How far round, in cells. */
  round: number,
): Steps<void> {
  const down = wide.length / across;
  const sums = new Float32Array(wide.length * SUMS);
  for (let j = 0, k = 0; j < down; j++) {
    if (!(j % SQUARE)) yield;
    for (let i = 0; i < across; i++, k += SUMS) {
      // A few pixels say it: their light is evened out over many cells.
      const step = Math.max(1, cell >> 1);
      for (let y = j * cell; y < Math.min(height, (j + 1) * cell); y += step) {
        const to = y * width + Math.min(width, (i + 1) * cell);
        for (let at = y * width + i * cell; at < to; at += step) {
          const m = mask[at];
          if (m <= PARTLY[0] || m >= PARTLY[1]) continue;
          const a = m / 255;
          sums[k]++;
          sums[k + 1] += a;
          sums[k + 2] += a * a;
          for (let c = 0; c < 3; c++) {
            sums[k + 3 + c] += pixels[at * 4 + c];
            sums[k + 6 + c] += pixels[at * 4 + c] * a;
            sums[k + 9 + c] += pixels[at * 4 + c] ** 2;
          }
        }
      }
    }
  }
  boxBlur(sums, across, down, round, SUMS);
  for (let k = 0; k < wide.length; k++) {
    if (!wide[k]) continue;
    const o = k * SUMS;
    const n = sums[o];
    // How much another light all of them is than none of them, by how the two go together.
    const varies = n * sums[o + 2] - sums[o + 1] ** 2;
    if (!(varies > 1e-3 * n * n)) continue;
    for (let c = 0; c < 3; c++) {
      const both = n * sums[o + 6 + c] - sums[o + 1] * sums[o + 3 + c];
      const light = n * sums[o + 9 + c] - sums[o + 3 + c] ** 2;
      // An edge says all there is of their light; a shade on an arm goes its own way.
      const told = (both * both) / Math.max(1e-6, varies * light);
      if (Math.abs(both / varies) > APART && told > TOLD) wide[k] = 0;
    }
  }
}

/** Of each stretch where it isn't clear, one after another, whether it looks alike on most of it: else none of it is so. */
function mostly(
  alike: Uint8Array,
  all: Uint8Array,
  across: number,
  /** Stretches no farther than this apart are one, in cells. */
  reach: number,
) {
  const down = all.length / across;
  const seen = new Uint8Array(all.length);
  for (let start = 0; start < all.length; start++) {
    if (!all[start] || seen[start]) continue;
    const stretch = [start];
    seen[start] = 1;
    let count = 0;
    for (const k of stretch) {
      count += alike[k];
      const i = k % across;
      const j = (k - i) / across;
      const [left, right] = [i - reach, i + reach];
      for (let y = Math.max(0, j - reach); y <= j + reach && y < down; y++) {
        for (let x = Math.max(0, left); x <= right && x < across; x++) {
          const next = y * across + x;
          if (!all[next] || seen[next]) continue;
          seen[next] = 1;
          stretch.push(next);
        }
      }
    }
    if (count >= MOST * stretch.length) continue;
    for (const k of stretch) alike[k] = 0;
  }
}

export function* unsureOf({
  pixels,
  mask,
  width,
  height,
  soft,
  cell,
}: {
  pixels: Uint8ClampedArray;
  mask: ArrayLike<number>;
  width: number;
  height: number;
  /** How far in from an edge a mask is soft, in pixels. */
  soft: number;
  cell: number;
}): Steps<Unsure | null> {
  const across = Math.ceil(width / cell);
  const down = Math.ceil(height / cell);
  const count = across * down;
  const partly = new Float32Array(count);
  const along = new Float32Array(count);
  for (let y = 0; y < height; y++) {
    if (!(y % SQUARE)) yield;
    const row = Math.floor(y / cell) * across;
    for (let i = 0, at = y * width; i < across; i++) {
      let some = 0;
      let sum = 0;
      for (const to = Math.min((y + 1) * width, at + cell); at < to; at++) {
        const a = mask[at];
        if (a > PARTLY[0] && a < PARTLY[1]) some++;
        sum += a;
      }
      partly[row + i] += some;
      along[row + i] += sum;
    }
  }
  const isPartly = new Uint8Array(count);
  let any = false;
  for (let j = 0, k = 0; j < down; j++) {
    const high = Math.min(cell, height - j * cell);
    for (let i = 0; i < across; i++, k++) {
      const all = high * Math.min(cell, width - i * cell);
      along[k] /= 255 * all;
      if (partly[k] >= MOSTLY * all) {
        isPartly[k] = 1;
        any = true;
      }
    }
  }
  if (!any) return null;
  const reach = Math.max(1, Math.round((WIDE * soft) / cell));
  const wide = leastRound(
    leastRound(isPartly, down, across, 1, across, reach),
    across,
    down,
    across,
    1,
    reach,
  );
  yield;
  if (!wide.includes(1)) return null;
  const on = { pixels, mask, width, height, cell };
  const all = wide.slice();
  yield* alikeOnly(wide, on, across, soft / cell / 2);
  mostly(wide, all, across, reach);
  if (!wide.includes(1)) return null;
  const far = distanceToShape({
    data: mapped(new Uint8ClampedArray(wide.length), wide, (n) => 255 * n),
    width: across,
    height: down,
  });
  const share = new Float32Array(count);
  const edge = soft / cell;
  let [left, top, right, bottom] = [across, down, 0, 0];
  for (let k = 0; k < count; k++) {
    share[k] = 1 - rise(GOES_OVER[0] * edge, GOES_OVER[1] * edge, far[k]);
    if (!share[k]) continue;
    const i = k % across;
    const j = (k - i) / across;
    left = Math.min(left, i);
    right = Math.max(right, i);
    top = Math.min(top, j);
    bottom = Math.max(bottom, j);
  }
  yield;
  boxBlur(along, across, down, Math.max(1, edge), 1);
  for (let k = 0; k < count; k++) along[k] = rise(0.08, 0.85, along[k]);
  return {
    cell,
    across,
    down,
    share,
    along,
    box: {
      left: Math.max(0, (left - 1) * cell),
      top: Math.max(0, (top - 1) * cell),
      right: Math.min(width, (right + 2) * cell),
      bottom: Math.min(height, (bottom + 2) * cell),
    },
  };
}

/** What cells say at a pixel, between them. */
export function cellsAt(
  { cell, across, down }: Unsure,
  cells: Float32Array,
  x: number,
  y: number,
): number {
  const fx = Math.min(across - 1, Math.max(0, (x + 0.5) / cell - 0.5));
  const fy = Math.min(down - 1, Math.max(0, (y + 0.5) / cell - 0.5));
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const u = fx - i;
  const v = fy - j;
  const a = j * across + i;
  const b = i < across - 1 ? a + 1 : a;
  const c = j < down - 1 ? across : 0;
  return (
    (cells[a] * (1 - u) + cells[b] * u) * (1 - v) +
    (cells[a + c] * (1 - u) + cells[b + c] * u) * v
  );
}

/** The field with what isn't clear going along only as far as it is the person. */
export function goingAlong(
  field: LiquifyField,
  unsure: Unsure,
  /** Where the field's cells are in the picture `unsure` is of: pixels a cell, and its first corner. */
  lies: { kx: number; ky: number; x: number; y: number },
  /** What is behind them is itself moved so, over the same cells. */
  behind: LiquifyField | null = null,
): LiquifyField {
  const { width, height } = field;
  const dx = new Float32Array(field.dx.length);
  const dy = new Float32Array(field.dy.length);
  for (let j = 0, k = 0; j < height; j++) {
    const y = lies.y + (j + 0.5) * lies.ky - 0.5;
    for (let i = 0; i < width; i++, k++) {
      const x = lies.x + (i + 0.5) * lies.kx - 0.5;
      const by = cellsAt(unsure, unsure.along, x, y);
      const bx = behind ? behind.dx[k] : 0;
      const ty = behind ? behind.dy[k] : 0;
      dx[k] = bx + (field.dx[k] - bx) * by;
      dy[k] = ty + (field.dy[k] - ty) * by;
    }
  }
  return { ...field, dx, dy };
}
