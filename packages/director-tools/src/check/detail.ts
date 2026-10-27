// Whether a part of a picture carries as much detail as what is around it,
// at each size: the grain (1 px) and the clumps and twigs a few pixels
// across (2–8 px). A fill that matches its surroundings' color but not
// their detail reads as "something was here": the quieter part has the
// shape of what was taken away. Pure; what it takes is in scales.ts.

import type { Pixels } from '@photo/engine';

import { type QualityRegion, regionOnly, regionsOf } from './regions';
import {
  bands,
  lightness,
  type Mask,
  type MeasureProblem,
  median,
  opaque,
  ringOf,
  ringReach,
  sizeProblem,
} from './scales';

/** The block sides the grain and the clumps are judged in, in pixels: a few times the size each band holds, so a block's mean is steady. */
const BLOCKS = { fine: 16, middle: 32 } as const;
/**
 * Detail under this share of what is around it is weak. One surface's
 * detail drifts from place to place with its light and its angle to the
 * camera by about a third; past 40 % under is more than that, and is
 * where `qualityOf` too says a texture was lost.
 */
const WEAK = 0.6;
/** Around this little detail (0–1 of lightness, under a level of 255) there is none to match: what 8-bit rounding and a faint grain leave on a clear sky. */
const FLOOR = 0.003;
/** A pixel changed when a channel moved more than this (of 255): above a JPEG's own rounding when saved again. */
const CHANGED = 2;
/** Blocks with less of the part than this share are not judged on their own: their few pixels say too little. */
const PART_LEAST = 0.25;

export type ScaleMatch = {
  /** The part's detail ÷ what is around it of its kind: 1 the same, below 1 quieter; null when there is nothing around to compare with. */
  ring: number | null;
  /** The part's detail now ÷ before, when the picture before is given. */
  before: number | null;
  /** Parts quieter than what is around them, `amount` % quieter, the biggest first. */
  weak: QualityRegion[];
};

/** The grain's match and the clumps'; `notJudged` says why nothing was judged. */
export type DetailMatch = {
  fine: ScaleMatch;
  middle: ScaleMatch;
  notJudged?: string;
};

export type DetailOptions = {
  /** The part judged (the pixels changed); else, with `before`, where the two differ, else (with `kinds`) every part against its neighbours. */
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
  /** Mean detail per block, of its opaque pixels; -1 with none. */
  energy: Float32Array;
  /** The label most of each block has. */
  kind: Int32Array;
};

function blocksOf(
  values: Float32Array,
  seen: Mask,
  width: number,
  height: number,
  side: number,
  kinds: Uint16Array,
): Blocks {
  const columns = Math.ceil(width / side);
  const rows = Math.ceil(height / side);
  const n = columns * rows;
  const energy = new Float32Array(n);
  const kind = new Int32Array(n);
  const tally = new Map<number, number>();
  for (let b = 0; b < n; b++) {
    const x0 = (b % columns) * side;
    const y0 = Math.floor(b / columns) * side;
    let sum = 0;
    let count = 0;
    tally.clear();
    // Kinds come in regions: a run of one label is counted at its end.
    let label = -1;
    let run = 0;
    for (let y = y0; y < Math.min(height, y0 + side); y++) {
      for (let x = x0; x < Math.min(width, x0 + side); x++) {
        const p = y * width + x;
        if (!seen[p]) continue;
        sum += values[p];
        count += 1;
        if (kinds[p] === label) run++;
        else {
          if (run) tally.set(label, (tally.get(label) ?? 0) + run);
          label = kinds[p];
          run = 1;
        }
      }
    }
    if (run) tally.set(label, (tally.get(label) ?? 0) + run);
    energy[b] = count ? sum / count : -1;
    let most = 0;
    for (const [each, many] of tally) {
      if (many > most) {
        kind[b] = each;
        most = many;
      }
    }
  }
  return { columns, rows, energy, kind };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * One size's match of a part against its ring: the ring's median detail
 * per kind (a median, so what leaks in across the edge of another kind
 * does not count); each block's part (its pixels in the part) against its
 * kind's.
 */
function partMatch(
  now: Float32Array,
  was: Float32Array | null,
  seen: Mask,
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
    if (!ring[p] || !seen[p]) continue;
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
  let many = 0;
  let had = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (part[p] <= 127 || !seen[p]) continue;
      const around = ringLevel.get(kindAt(p));
      if (around === undefined) continue;
      const b = Math.floor(y / side) * columns + Math.floor(x / side);
      inside[b] += now[p];
      expected[b] += around;
      count[b] += 1;
      sum += now[p];
      expectedSum += around;
      many += 1;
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
      many && expectedSum / many >= FLOOR ? round2(sum / expectedSum) : null,
    before: was && had > 0 ? round2(sum / had) : null,
    weak: regionsOf(weak, columns, rows, side, width, height, 1).map(
      regionOnly,
    ),
  };
}

/** Each block against the blocks of its kind a ring's reach around it, past its own neighbours (which may be quiet with it). */
function neighbourMatch(
  now: Float32Array,
  seen: Mask,
  width: number,
  height: number,
  side: number,
  kinds: Uint16Array,
): ScaleMatch {
  const reach = ringReach(width, height);
  const { columns, rows, energy, kind } = blocksOf(
    now,
    seen,
    width,
    height,
    side,
    kinds,
  );
  const weak = new Float32Array(columns * rows);
  const span = Math.max(2, Math.ceil((reach * 2) / side));
  // Every few blocks over that reach (about 80 of them): a steady median
  // at any size of picture.
  const stride = Math.max(1, Math.floor(span / 4));
  const far = stride * Math.floor(span / stride);
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < columns; bx++) {
      const b = by * columns + bx;
      if (energy[b] < 0) continue;
      const list: number[] = [];
      for (let y = by - far; y <= by + far; y += stride) {
        for (let x = bx - far; x <= bx + far; x += stride) {
          if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
          if (Math.abs(x - bx) <= 1 && Math.abs(y - by) <= 1) continue;
          const o = y * columns + x;
          if (energy[o] >= 0 && kind[o] === kind[b]) list.push(energy[o]);
        }
      }
      const expected = median(list);
      // Four or more, so one odd neighbour does not set what is expected.
      if (list.length < 4 || expected < FLOOR) continue;
      const share = energy[b] / expected;
      if (share < WEAK) weak[b] = Math.max(1, (1 - share) * 100);
    }
  }
  return {
    ring: null,
    before: null,
    weak: regionsOf(weak, columns, rows, side, width, height, 1).map(
      regionOnly,
    ),
  };
}

const NONE: ScaleMatch = { ring: null, before: null, weak: [] };

/**
 * How the detail of a part of `picture` matches what is around it, at the
 * grain's size and the clumps'. The part is `options.part`, else where the
 * picture differs from `options.before`. With neither, every block is
 * judged against its neighbours of its kind, which needs `options.kinds`:
 * without them a sky, a soft background or a smooth wall beside texture
 * would read as quieter, so nothing is judged (`notJudged` says so). With
 * kinds, a part is only compared with what is around it of its own kind
 * (the same material at the same depth). Returns, at each size, the part's
 * detail as a share of its ring's (and of its own before), and the parts
 * quieter than around them by more than 40 %; a problem when what is
 * given is not the picture's size.
 */
export function detailMatch(
  picture: Pixels,
  options: DetailOptions = {},
): DetailMatch | MeasureProblem {
  const { width, height } = picture;
  const { before, kinds } = options;
  const problem = sizeProblem(picture, {
    before,
    kinds,
    part: options.part,
  });
  if (problem) return problem;
  const part = options.part ?? (before ? changedOf(picture, before) : null);
  if (!part && !kinds) {
    return {
      fine: NONE,
      middle: NONE,
      notJudged: 'detail is judged against its own kind: give kinds or a part',
    };
  }
  const seen = opaque(picture);
  const now = bands(lightness(picture), width, height, seen);
  const was = before
    ? bands(lightness(before), width, height, opaque(before))
    : null;
  const ring = part
    ? ringOf(part, width, height, ringReach(width, height))
    : null;
  const match = (size: 'fine' | 'middle') => {
    if (!part || !ring) {
      return neighbourMatch(
        now[size],
        seen,
        width,
        height,
        BLOCKS[size],
        kinds as Uint16Array,
      );
    }
    return partMatch(
      now[size],
      was?.[size] ?? null,
      seen,
      width,
      height,
      BLOCKS[size],
      part,
      ring,
      kinds,
    );
  };
  return { fine: match('fine'), middle: match('middle') };
}
