// Whether a part of a picture carries as much detail as what is around it,
// at each size: the grain (1 px) and the clumps and twigs a few pixels
// across (2–8 px). A fill that matches its surroundings' color but not
// their detail reads as "something was here": the quieter part has the
// shape of what was taken away. Pure.

import type { Pixels } from '@photo/engine';

import { type QualityRegion, regionsOf } from './regions';
import {
  bands,
  lightness,
  type Mask,
  median,
  ringOf,
  ringReach,
} from './scales';

/** The block sides the grain and the clumps are judged in, in pixels. */
const BLOCKS = { fine: 16, middle: 32 } as const;
/** Detail under this share of what is around it is weak. */
const WEAK = 0.6;
/** Around this little detail (0–1 of lightness) there is none to match: a clear sky. */
const FLOOR = 0.003;
/** A pixel changed when a channel moved more than this (of 255). */
const CHANGED = 2;

export type ScaleMatch = {
  /** The part's detail ÷ what is around it of its kind: 1 the same, below 1 quieter; null when there is nothing around to compare with. */
  ring: number | null;
  /** The part's detail now ÷ before, when the picture before is given. */
  before: number | null;
  /** Parts quieter than what is around them, `amount` % quieter, the biggest first. */
  weak: QualityRegion[];
};

/** The grain's match and the clumps'. */
export type DetailMatch = { fine: ScaleMatch; middle: ScaleMatch };

export type DetailOptions = {
  /** The part judged (the pixels changed); else, with `before`, where the two differ, else every part against its neighbours. */
  part?: Mask;
  /** The picture before the change, the same size. */
  before?: Pixels;
  /** A label per pixel: what is the same material at the same depth shares one, and a part is only compared with what is around it of its own label. */
  kinds?: Uint16Array;
};

/** Where `now` differs from `before` by more than `CHANGED` in a channel. */
function changedOf(now: Pixels, before: Pixels): Mask {
  const mask = new Uint8Array(now.width * now.height);
  for (let p = 0; p < mask.length; p++) {
    for (let c = 0; c < 3; c++) {
      if (Math.abs(now.data[p * 4 + c] - before.data[p * 4 + c]) > CHANGED) {
        mask[p] = 255;
        break;
      }
    }
  }
  return mask;
}

type Blocks = {
  columns: number;
  rows: number;
  /** Mean detail per block. */
  energy: Float32Array;
  /** The label most of each block has. */
  kind: Int32Array;
};

function blocksOf(
  values: Float32Array,
  width: number,
  height: number,
  side: number,
  kinds: Uint16Array | undefined,
): Blocks {
  const columns = Math.ceil(width / side);
  const rows = Math.ceil(height / side);
  const n = columns * rows;
  const energy = new Float32Array(n);
  const count = new Float32Array(n);
  const kind = new Int32Array(n);
  const tally: Map<number, number>[] = kinds
    ? Array.from({ length: n }, () => new Map())
    : [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const b = Math.floor(y / side) * columns + Math.floor(x / side);
      energy[b] += values[p];
      count[b] += 1;
      if (kinds) tally[b].set(kinds[p], (tally[b].get(kinds[p]) ?? 0) + 1);
    }
  }
  for (let b = 0; b < n; b++) {
    energy[b] /= count[b];
    let most = 0;
    for (const [label, many] of tally[b] ?? []) {
      if (many > most) {
        kind[b] = label;
        most = many;
      }
    }
  }
  return { columns, rows, energy, kind };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Blocks with less of the part than this share are not judged on their own. */
const PART_LEAST = 0.25;

/**
 * One size's match of a part against its ring: the ring's median detail
 * per kind (a median, so what leaks in across the edge of another kind
 * does not count); each block's part (its pixels in the part) against its
 * kind's.
 */
function partMatch(
  now: Float32Array,
  was: Float32Array | null,
  width: number,
  height: number,
  side: number,
  part: Mask,
  ring: Mask,
  kinds: Uint16Array | undefined,
): ScaleMatch {
  const kindAt = (p: number) => (kinds ? kinds[p] : 0);
  const ringValues = new Map<number, number[]>();
  for (let p = 0; p < width * height; p++) {
    if (!ring[p]) continue;
    const list = ringValues.get(kindAt(p)) ?? [];
    list.push(now[p]);
    ringValues.set(kindAt(p), list);
  }
  const ringLevel = new Map(
    [...ringValues].map(([label, list]) => [label, median(list)]),
  );
  const columns = Math.ceil(width / side);
  const rows = Math.ceil(height / side);
  const inside = new Float32Array(columns * rows);
  const expected = new Float32Array(columns * rows);
  const count = new Float32Array(columns * rows);
  let sum = 0;
  let expectedSum = 0;
  let had = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (part[p] <= 127) continue;
      const around = ringLevel.get(kindAt(p));
      if (around === undefined) continue;
      const b = Math.floor(y / side) * columns + Math.floor(x / side);
      inside[b] += now[p];
      expected[b] += around;
      count[b] += 1;
      sum += now[p];
      expectedSum += around;
      if (was) had += was[p];
    }
  }
  const weak = new Float32Array(columns * rows);
  for (let b = 0; b < columns * rows; b++) {
    if (count[b] < PART_LEAST * side * side) continue;
    if (expected[b] / count[b] < FLOOR) continue;
    const share = inside[b] / expected[b];
    if (share < WEAK) weak[b] = Math.max(1, (1 - share) * 100);
  }
  return {
    ring:
      expectedSum > 0 && expectedSum / Math.max(1, sumCount(count)) >= FLOOR
        ? round2(sum / expectedSum)
        : null,
    before: was && had > 0 ? round2(sum / had) : null,
    weak: regionsOf(weak, columns, rows, side, width, height, 1),
  };
}

const sumCount = (count: Float32Array) => count.reduce((a, b) => a + b, 0);

/** One size's match of a part against its ring, or (no part) each block against its neighbours. */
function matchOf(
  now: Float32Array,
  was: Float32Array | null,
  width: number,
  height: number,
  side: number,
  part: Mask | null,
  kinds: Uint16Array | undefined,
): ScaleMatch {
  const reach = ringReach(width, height);
  if (part) {
    const ring = ringOf(part, width, height, reach);
    return partMatch(now, was, width, height, side, part, ring, kinds);
  }
  const { columns, rows, energy, kind } = blocksOf(
    now,
    width,
    height,
    side,
    kinds,
  );
  const weak = new Float32Array(columns * rows);
  // No part: each block against the blocks of its kind a ring's reach
  // around it, past its own neighbours (which may be quiet with it).
  const span = Math.max(2, Math.ceil((reach * 2) / side));
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < columns; bx++) {
      const b = by * columns + bx;
      const list: number[] = [];
      for (let y = by - span; y <= by + span; y++) {
        for (let x = bx - span; x <= bx + span; x++) {
          if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
          if (Math.abs(x - bx) <= 1 && Math.abs(y - by) <= 1) continue;
          const o = y * columns + x;
          if (kind[o] === kind[b]) list.push(energy[o]);
        }
      }
      const expected = median(list);
      if (list.length < 4 || expected < FLOOR) continue;
      const share = energy[b] / expected;
      if (share < WEAK) weak[b] = Math.max(1, (1 - share) * 100);
    }
  }
  return {
    ring: null,
    before: null,
    weak: regionsOf(weak, columns, rows, side, width, height, 1),
  };
}

/**
 * How the detail of a part of `picture` matches what is around it, at the
 * grain's size and the clumps'. The part is `options.part`, else where the
 * picture differs from `options.before`; with neither, every block is
 * judged against its neighbours. With `options.kinds`, a part is only
 * compared with what is around it of its own kind (the same material at
 * the same depth). Returns, at each size, the part's detail as a share of
 * its ring's (and of its own before), and the parts quieter than around
 * them by more than 40 %. The pictures must be the same size.
 */
export function detailMatch(
  picture: Pixels,
  options: DetailOptions = {},
): DetailMatch {
  const { width, height } = picture;
  const { before, kinds } = options;
  const part = options.part ?? (before ? changedOf(picture, before) : null);
  const now = bands(lightness(picture), width, height);
  const was = before ? bands(lightness(before), width, height) : null;
  return {
    fine: matchOf(
      now.fine,
      was?.fine ?? null,
      width,
      height,
      BLOCKS.fine,
      part,
      kinds,
    ),
    middle: matchOf(
      now.middle,
      was?.middle ?? null,
      width,
      height,
      BLOCKS.middle,
      part,
      kinds,
    ),
  };
}
