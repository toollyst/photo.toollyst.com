// Whether a part of a picture carries as much detail as what is around it,
// at each size: the grain (1 px) and the clumps and twigs a few pixels
// across (2–8 px). A fill that matches its surroundings' color but not
// their detail reads as "something was here": the quieter part has the
// shape of what was taken away. Pure; what it takes is in scales.ts.

import type { Pixels } from '@photo/engine';

import { type QualityRegion, regionOnly, regionsOf } from './regions';
import {
  batch,
  make,
  type Plan,
  type Runner,
  rangesOf,
  rowsPart,
  runPlan,
  runPlanOn,
  STRIP,
  shareable,
  task,
} from './runner';
import {
  type Bands,
  cropValues,
  type Mask,
  type MeasureProblem,
  median,
  type PartReading,
  partReading,
  partReadingOn,
  type Reading,
  readingOf,
  ringReach,
  sizeProblem,
} from './scales';

/** The block sides the grain and the clumps are judged in, in pixels: a few times the size each band holds, so a block's mean is steady. */
const BLOCKS = { fine: 16, middle: 32 } as const;
const SIZES = ['fine', 'middle'] as const;
type Size = (typeof SIZES)[number];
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

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Where a reading's blocks go in the whole picture, for `regionsOf`. */
const placeOf = ({ box, whole }: Reading) => ({
  x: box.x,
  y: box.y,
  width: whole.width,
  height: whole.height,
});

/** A band of a size: its values, and how a pixel finds its own (a value a pixel, or its half-size pixel's, `width` of them across). */
type Band = { values: Float32Array; shift: number; width: number };

const bandOf = (bands: Bands, size: Size, width: number): Band =>
  size === 'fine'
    ? { values: bands.fine, shift: 0, width }
    : { values: bands.middle, shift: 1, width: bands.middleWidth };

/**
 * The median of the band over the `ring` pixels seen, per label of
 * `kinds` (all one without): a median, so what leaks in across the edge
 * of another kind does not count. NaN for a label with none.
 */
function ringLevels(
  band: Band,
  reading: Reading,
  ring: Mask,
  kinds: Uint16Array | undefined,
): Float32Array {
  const { width, height } = reading.picture;
  const seen = reading.seen();
  const { values, shift } = band;
  const levels = new Float32Array(kinds ? 65536 : 1).fill(Number.NaN);
  const starts = new Uint32Array(levels.length + 1);
  for (let p = 0; p < width * height; p++) {
    if (ring[p] && seen[p]) starts[(kinds ? kinds[p] : 0) + 1]++;
  }
  // Each label's values together, as a counting sort.
  for (let k = 1; k < starts.length; k++) starts[k] += starts[k - 1];
  const list = new Float32Array(starts[levels.length]);
  const next = starts.slice(0, levels.length);
  for (let y = 0; y < height; y++) {
    const row = (y >> shift) * band.width;
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (!ring[p] || !seen[p]) continue;
      list[next[kinds ? kinds[p] : 0]++] = values[row + (x >> shift)];
    }
  }
  for (let k = 0; k < levels.length; k++) {
    if (starts[k + 1] > starts[k]) {
      levels[k] = median(list.subarray(starts[k], starts[k + 1]));
    }
  }
  return levels;
}

/** One size's match of a part against its ring: each block's part (its pixels in the part) against the ring's level of its kind. */
function partMatch(
  now: Band,
  was: Band | null,
  reading: Reading,
  side: number,
  part: Mask,
  ring: Mask,
  kinds: Uint16Array | undefined,
): ScaleMatch {
  const { width, height } = reading.picture;
  const seen = reading.seen();
  const levels = ringLevels(now, reading, ring, kinds);
  const { values, shift } = now;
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
    const blocks = ((y / side) | 0) * columns;
    const row = (y >> shift) * now.width;
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (part[p] <= 127 || !seen[p]) continue;
      const around = levels[kinds ? kinds[p] : 0];
      if (Number.isNaN(around)) continue;
      const q = row + (x >> shift);
      const b = blocks + ((x / side) | 0);
      inside[b] += values[q];
      expected[b] += around;
      count[b] += 1;
      sum += values[q];
      expectedSum += around;
      many += 1;
      if (was) had += was.values[q];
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
    weak: regionsOf(
      weak,
      columns,
      rows,
      side,
      width,
      height,
      1,
      placeOf(reading),
    ).map(regionOnly),
  };
}

/**
 * The label most of each block's seen pixels have, for the blocks of the
 * grain (16 px) and of the clumps (32 px, four of those), in rows `from`–
 * `to` (whole strips: whole blocks of both), into `fine` and `middle`.
 * Kinds come in regions: a block holds few labels, and a run of one is
 * counted at its end.
 */
export function blockKindRows({
  kinds,
  seen,
  width,
  height,
  fine,
  middle,
  from,
  to,
}: {
  kinds: Uint16Array;
  seen: Mask;
  width: number;
  height: number;
  fine: Int32Array;
  middle: Int32Array;
  from: number;
  to: number;
}) {
  const side = BLOCKS.fine;
  const columns = Math.ceil(width / side);
  const rows = Math.ceil(height / side);
  const first = (from / side) * columns;
  const last = Math.min(rows, Math.ceil(to / side)) * columns;
  // Each block's labels in the order first met and their tallies, one
  // after another (`starts`): a block holds few.
  const starts = new Uint32Array(last - first + 1);
  let labels = new Int32Array(Math.max(1, last - first));
  let tallies = new Float64Array(labels.length);
  let at = 0;
  const tally = (start: number, label: number, run: number) => {
    for (let i = start; i < at; i++) {
      if (labels[i] === label) {
        tallies[i] += run;
        return;
      }
    }
    if (at === labels.length) {
      const more = new Int32Array(labels.length * 2);
      more.set(labels);
      labels = more;
      const moreTallies = new Float64Array(tallies.length * 2);
      moreTallies.set(tallies);
      tallies = moreTallies;
    }
    labels[at] = label;
    tallies[at] = run;
    at += 1;
  };
  /** The label with the most, the first met on a tie; -1 with none. */
  const mostOf = (
    start: number,
    end: number,
    own: Int32Array,
    many: Float64Array,
  ) => {
    let best = 0;
    let kind = -1;
    for (let i = start; i < end; i++) {
      if (many[i] > best) {
        best = many[i];
        kind = own[i];
      }
    }
    return kind;
  };
  for (let b = first; b < last; b++) {
    const here = b - first;
    starts[here] = at;
    const x0 = (b % columns) * side;
    const y0 = Math.floor(b / columns) * side;
    const x1 = Math.min(width, x0 + side);
    const y1 = Math.min(height, y0 + side);
    let label = -1;
    let run = 0;
    for (let y = y0; y < y1; y++) {
      for (let p = y * width + x0; p < y * width + x1; p++) {
        if (!seen[p]) continue;
        if (kinds[p] === label) run++;
        else {
          if (run) tally(starts[here], label, run);
          label = kinds[p];
          run = 1;
        }
      }
    }
    if (run) tally(starts[here], label, run);
  }
  starts[last - first] = at;
  for (let b = first; b < last; b++) {
    fine[b] = mostOf(starts[b - first], starts[b - first + 1], labels, tallies);
  }
  const bigColumns = Math.ceil(width / BLOCKS.middle);
  const bigRows = Math.ceil(height / BLOCKS.middle);
  const own = new Int32Array(4 * side * side);
  const many = new Float64Array(4 * side * side);
  const bigLast = Math.min(bigRows, Math.ceil(to / BLOCKS.middle)) * bigColumns;
  for (let b = (from / BLOCKS.middle) * bigColumns; b < bigLast; b++) {
    const bx = (b % bigColumns) * 2;
    const by = Math.floor(b / bigColumns) * 2;
    let n = 0;
    for (let y = by; y < Math.min(rows, by + 2); y++) {
      for (let x = bx; x < Math.min(columns, bx + 2); x++) {
        const small = y * columns + x - first;
        for (let i = starts[small]; i < starts[small + 1]; i++) {
          let j = 0;
          while (j < n && own[j] !== labels[i]) j++;
          if (j === n) {
            own[n] = labels[i];
            many[n] = 0;
            n += 1;
          }
          many[j] += tallies[i];
        }
      }
    }
    middle[b] = mostOf(0, n, own, many);
  }
}

/** `blockKindRows` as a task: each job reads its strips' rows, and writes their rows of blocks of both sizes. */
export const kindsTask = task('kinds', blockKindRows, {
  reads: (j) =>
    [j.kinds, j.seen].map((array) => rowsPart(array, j.width, j.from, j.to)),
  writes: (j) =>
    [j.fine, j.middle].map((array, i) => {
      const side = i ? BLOCKS.middle : BLOCKS.fine;
      return rowsPart(
        array,
        Math.ceil(j.width / side),
        j.from / side,
        Math.ceil(j.to / side),
      );
    }),
});

/**
 * Each block's mean of a band over its seen pixels (-1 with none), for
 * the blocks in rows `from`–`to` (whole strips) of the picture, into
 * `energy`: the grain's pixel by pixel (`seen`, or all), the clumps' by
 * their half-size pixels, each weighed by how much of it is seen
 * (`share`). Each row's run through a block added to the block's sums,
 * in the pixels' order.
 */
export function blockMeanRows({
  values,
  shift,
  seen,
  share,
  width,
  height,
  rowWidth,
  side,
  energy,
  from,
  to,
}: {
  values: Float32Array;
  shift: number;
  seen: Mask | undefined;
  share: Float32Array;
  width: number;
  height: number;
  rowWidth: number;
  side: number;
  energy: Float32Array;
  from: number;
  to: number;
}) {
  const columns = Math.ceil(width / side);
  const rows = Math.ceil(height / side);
  const firstRow = from / side;
  const lastRow = Math.min(rows, Math.ceil(to / side));
  const sum = new Float64Array((lastRow - firstRow) * columns);
  const count = new Float64Array(sum.length);
  // A row of the band holds `1 << shift` of the picture's.
  const small = side >> shift;
  const yFrom = from >> shift;
  const yTo = Math.ceil(to / (1 << shift));
  for (let y = yFrom; y < yTo; y++) {
    const blocks = (((y / small) | 0) - firstRow) * columns;
    const row = y * rowWidth;
    for (let x = 0, b = blocks; x < rowWidth; b++) {
      const end = row + Math.min(rowWidth, x + small);
      let total = sum[b];
      let many = count[b];
      if (!shift) {
        for (let p = row + x; p < end; p++) {
          if (seen && !seen[p]) continue;
          total += values[p];
          many += 1;
        }
      } else {
        for (let q = row + x; q < end; q++) {
          const weight = share[q];
          if (!weight) continue;
          total += values[q] * weight;
          many += weight;
        }
      }
      sum[b] = total;
      count[b] = many;
      x += small;
    }
  }
  const at = firstRow * columns;
  for (let i = 0; i < sum.length; i++) {
    energy[at + i] = count[i] ? sum[i] / count[i] : -1;
  }
}

/** `blockMeanRows` as a task: each job reads its strips' rows (of the band's level), and writes their rows of blocks. */
export const meansTask = task('means', blockMeanRows, {
  reads: (j) => {
    const from = j.from >> j.shift;
    const to = Math.ceil(j.to / (1 << j.shift));
    const weights = j.shift ? [j.share] : j.seen ? [j.seen] : [];
    return [j.values, ...weights].map((array) =>
      rowsPart(array, j.rowWidth, from, to),
    );
  },
  writes: (j) => [
    rowsPart(
      j.energy,
      Math.ceil(j.width / j.side),
      j.from / j.side,
      Math.ceil(j.to / j.side),
    ),
  ],
});

/**
 * Blocks in rows `from`–`to` (of blocks) against the blocks of their kind
 * every `stride` blocks out to `far` around them, past their own
 * neighbours (which may be quiet with them), into `weak` (% quieter).
 */
export function neighbourRows({
  energy,
  kind,
  columns,
  rows,
  far,
  stride,
  weak,
  from,
  to,
}: {
  energy: Float32Array;
  kind: Int32Array;
  columns: number;
  rows: number;
  far: number;
  stride: number;
  weak: Float32Array;
  from: number;
  to: number;
}) {
  const list = new Float32Array((2 * Math.floor(far / stride) + 1) ** 2);
  for (let by = from; by < to; by++) {
    for (let bx = 0; bx < columns; bx++) {
      const b = by * columns + bx;
      if (energy[b] < 0) continue;
      let many = 0;
      for (let y = by - far; y <= by + far; y += stride) {
        if (y < 0 || y >= rows) continue;
        for (let x = bx - far; x <= bx + far; x += stride) {
          if (x < 0 || x >= columns) continue;
          if (Math.abs(x - bx) <= 1 && Math.abs(y - by) <= 1) continue;
          const o = y * columns + x;
          if (energy[o] >= 0 && kind[o] === kind[b]) list[many++] = energy[o];
        }
      }
      // Four or more, so one odd neighbour does not set what is expected.
      if (many < 4) continue;
      const expected = median(list.subarray(0, many));
      if (expected < FLOOR) continue;
      const share = energy[b] / expected;
      if (share < WEAK) weak[b] = Math.max(1, (1 - share) * 100);
    }
  }
}

/** `neighbourRows` as a task: each job reads the blocks as far round its rows as it looks, and writes its rows of blocks. */
export const neighboursTask = task('neighbours', neighbourRows, {
  reads: (j) =>
    [j.energy, j.kind].map((array) =>
      rowsPart(array, j.columns, j.from - j.far, j.to + j.far),
    ),
  writes: (j) => [rowsPart(j.weak, j.columns, j.from, j.to)],
});

/** Each block against the blocks of its kind a ring's reach around it, past its own neighbours (which may be quiet with it). */
function* neighbourPlan(
  band: Band,
  reading: Reading,
  side: number,
  kind: Int32Array,
  seen: Mask | undefined,
  share: Float32Array,
): Plan<ScaleMatch> {
  const { width, height } = reading.picture;
  const { cut } = reading;
  const reach = ringReach(reading.whole.width, reading.whole.height);
  const columns = Math.ceil(width / side);
  const rows = Math.ceil(height / side);
  const energy = make(Float32Array, columns * rows, cut);
  yield batch(
    meansTask,
    rangesOf(height, cut.bands, STRIP).map(([from, to]) => ({
      values: band.values,
      shift: band.shift,
      seen,
      share,
      width,
      height,
      rowWidth: band.width,
      side,
      energy,
      from,
      to,
    })),
  );
  const weak = make(Float32Array, columns * rows, cut);
  const span = Math.max(2, Math.ceil((reach * 2) / side));
  // Every few blocks over that reach (about 80 of them): a steady median
  // at any size of picture.
  const stride = Math.max(1, Math.floor(span / 4));
  const far = stride * Math.floor(span / stride);
  yield batch(
    neighboursTask,
    rangesOf(rows, cut.bands).map(([from, to]) => ({
      energy,
      kind,
      columns,
      rows,
      far,
      stride,
      weak,
      from,
      to,
    })),
  );
  return {
    ring: null,
    before: null,
    weak: regionsOf(
      weak,
      columns,
      rows,
      side,
      width,
      height,
      1,
      placeOf(reading),
    ).map(regionOnly),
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
  const { before, kinds } = options;
  const problem = sizeProblem(picture, {
    before,
    kinds,
    part: options.part,
  });
  if (problem) return problem;
  const part = options.part ?? (before ? changedOf(picture, before) : null);
  if (!part) {
    return kinds ? detailOfWhole(readingOf(picture), kinds) : unjudged();
  }
  const around = partReading(picture, part);
  if (!around) return { fine: NONE, middle: NONE };
  const { box } = around.reading;
  return detailOfPart(around, {
    before: before && readingOf(before, box),
    kinds: kinds && cropValues(kinds, picture.width, box),
  });
}

/** Nothing to judge detail against: no kinds and no part. */
const unjudged = (): DetailMatch => ({
  fine: NONE,
  middle: NONE,
  notJudged: 'detail is judged against its own kind: give kinds or a part',
});

/**
 * `detailMatch`, the passes it reads run by `runner` (the whole picture
 * by kind, or the part); a part changed from `before` is found here.
 */
export async function detailMatchOn(
  picture: Pixels,
  options: DetailOptions,
  runner: Runner,
): Promise<DetailMatch | MeasureProblem> {
  const { before, kinds } = options;
  const problem = sizeProblem(picture, { before, kinds, part: options.part });
  if (problem) return problem;
  const part = options.part ?? (before ? changedOf(picture, before) : null);
  if (!part) {
    if (!kinds) return unjudged();
    const reading = readingOf(picture, undefined, runner);
    return runPlanOn(detailWholePlan(reading, kinds), runner);
  }
  const around = await partReadingOn(picture, part, runner, ['bands', 'ring']);
  if (!around) return { fine: NONE, middle: NONE };
  const { box } = around.reading;
  let was: Reading | undefined;
  if (before) {
    was = readingOf(before, box, runner);
    await runPlanOn(was.plans.bands(), runner);
  }
  return detailOfPart(around, {
    before: was,
    kinds: kinds && cropValues(kinds, picture.width, box),
  });
}

/**
 * `detailMatch` of a part's reading, which the other measures of the part
 * share; `before` and `kinds` are cut as the part's reading is.
 */
export function detailOfPart(
  { reading, part, ring }: PartReading,
  { before, kinds }: { before?: Reading; kinds?: Uint16Array } = {},
): DetailMatch {
  const { width } = reading.picture;
  const now = reading.bands();
  const was = before?.bands();
  const [fine, middle] = SIZES.map((size) =>
    partMatch(
      bandOf(now, size, width),
      was ? bandOf(was, size, width) : null,
      reading,
      BLOCKS[size],
      part,
      ring(),
      kinds,
    ),
  );
  return { fine, middle };
}

/** `detailMatch` of a whole picture's reading, each block against its neighbours of its kind. */
export function detailOfWhole(
  reading: Reading,
  kinds: Uint16Array,
): DetailMatch {
  return runPlan(detailWholePlan(reading, kinds));
}

/** `detailOfWhole` as a plan. */
export function* detailWholePlan(
  reading: Reading,
  kinds: Uint16Array,
): Plan<DetailMatch> {
  const { width, height } = reading.picture;
  const { cut } = reading;
  const now = yield* reading.plans.bands();
  const { seen } = yield* reading.plans.pixels();
  const half = yield* reading.plans.half();
  const kindOf = {
    fine: make(
      Int32Array,
      Math.ceil(width / BLOCKS.fine) * Math.ceil(height / BLOCKS.fine),
      cut,
    ),
    middle: make(
      Int32Array,
      Math.ceil(width / BLOCKS.middle) * Math.ceil(height / BLOCKS.middle),
      cut,
    ),
  };
  const shared = shareable(kinds, cut);
  yield batch(
    kindsTask,
    rangesOf(height, cut.bands, STRIP).map(([from, to]) => ({
      kinds: shared,
      seen,
      width,
      height,
      fine: kindOf.fine,
      middle: kindOf.middle,
      from,
      to,
    })),
  );
  const onlySeen = half.all ? undefined : seen;
  const fine = yield* neighbourPlan(
    bandOf(now, 'fine', width),
    reading,
    BLOCKS.fine,
    kindOf.fine,
    onlySeen,
    half.share,
  );
  const middle = yield* neighbourPlan(
    bandOf(now, 'middle', width),
    reading,
    BLOCKS.middle,
    kindOf.middle,
    onlySeen,
    half.share,
  );
  return { fine, middle };
}
