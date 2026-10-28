// Where a picture was touched, read from the picture alone, as a sharp-eyed
// viewer would find it: a part whose noise is not the camera's noise at
// that brightness, a part quieter than its neighbours of its kind, a part
// where the JPEG grid every other part carries is gone or out of step. A
// retouch passes when none is found. Pure; what it takes is in scales.ts.

import type { Pixels } from '@photo/engine';

import { detailWholePlan } from './detail';
import { type QualityRegion, regionOnly, regionsOf } from './regions';
import {
  allOf,
  batch,
  type Cut,
  make,
  type Plan,
  type Runner,
  rangesOf,
  returnsOnly,
  rowsPart,
  runPlan,
  runPlanOn,
  STRIP,
  task,
  WHOLE,
} from './runner';
import {
  deviationOf,
  type Mask,
  type MeasureProblem,
  median,
  type Reading,
  readingOf,
  sizeProblem,
  sortedMiddle,
  sortFloats,
} from './scales';

/** The side of the blocks judged, in pixels: four of the JPEG grid's cells, enough pixels for a block's noise to be read within about a tenth. */
const BLOCK = 32;
/** The JPEG grid's cell. */
const GRID = 8;
/**
 * The least share of a block's pixels that are flat and readable for its
 * noise to be read: a quarter of 32 × 32 is 256 pixels, its noise within
 * about a twentieth, so a block half texture is still read by its flat part.
 */
const FLAT_LEAST = 0.25;
/**
 * Noise outside this share of its neighbours' (either way) is not theirs.
 * One camera's noise at one brightness is the same over the frame, and a
 * block's estimate wanders by about a tenth; twice or half is another
 * source (a fill, a paste, a denoised patch).
 */
const NOISE_OFF = 2;
/**
 * Neighbours of a brightness within this of a block's are compared with
 * it: noise grows with the light (shot noise, as its square root), and
 * within 0.15 of lightness it changes by well under the `NOISE_OFF` mark.
 */
const SAME_LIGHT = 0.15;
/** A picture has a grid when its steps on the grid lead the rest by this share (and surely): under it a grid is too faint to be lost by anything. */
const GRID_LEAST = 0.06;
/**
 * How many standard errors the picture's grid must stand above nothing:
 * one-sided, about once in a thousand, and with the best of the 8 phases
 * taken, about once in a hundred for a picture with no grid.
 */
const GRID_SURE = 3;
/** A window has lost the grid when its lead is under this share of what its neighbours show: past what a JPEG's quantisation varies it by from block to block. */
const GRID_LOST = 0.5;
/**
 * The side of the windows the grid is judged in, in cells: 128 px, 128
 * segments on the grid a way. A JPEG of quality 90 leaves a step of about
 * half a level on its grid, and the grain spreads a segment's mean by
 * about a level: a window that size holds the grid about 7 standard
 * errors above none, enough to tell it lost over a whole picture's
 * windows; one of 64 px, about 4.
 */
const WINDOW = 16;
/** Windows start this many cells apart (64 px): half over one another, so a pasted part about a window across falls mostly in one. */
const STRIDE = 8;
/** How far round a window (in strides) its neighbours are, past those it overlaps: enough of a like texture to say what it should show. */
const AROUND = 3;
/**
 * Neighbours whose steps (off the grid) are within this many times a
 * window's either way are of a like texture: a JPEG's grid grows at most
 * as the steps do, so an untouched window shows at least two thirds of
 * what such neighbours show, above the mark for lost.
 */
const SAME_STEPS = 1.5;
/** The chance an untouched picture shows a place where the grid was lost, over all its windows: one in a hundred. */
const GRID_FALSE = 0.01;
/** A segment (8 steps along a cell's side) is read when this many of its steps are between readable pixels. */
const SEGMENT_LEAST = 4;
/** Steps under this on average (0–1 of lightness, a quarter of a level) are a flat window: nothing to read a grid in. */
const STEP_FLOOR = 0.25 / 255;

export type Tell = 'noise' | 'detail' | 'grid';

export type Tells = {
  /** Where it was touched, each with what gives it away and how much (the largest of its tells, %), the biggest first. */
  places: (QualityRegion & { by: Tell[] })[];
  /** The JPEG grid the picture carries: where its lines fall (0–7 across and down) and how much more its steps are on it than off it. Null when it has none. */
  grid: { x: number; y: number; strength: number } | null;
  /** How much of the picture (0–1) a paste would be found in by the grid it lost: where a window losing all of it would be sure. Null with no grid. */
  gridJudged: number | null;
  /** The tells not judged, and why. */
  notJudged: Partial<Record<Tell, string>>;
};

/**
 * Where the standard normal is passed with chance `p` (0–0.5), within
 * 0.0005 (Abramowitz and Stegun 26.2.23).
 */
function upperQuantile(p: number) {
  const t = Math.sqrt(-2 * Math.log(p));
  return (
    t -
    (2.515517 + 0.802853 * t + 0.010328 * t * t) /
      (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t)
  );
}

/** The picture's steps in 8 px segments (see `stepsOf`). */
type Segments = {
  across: Float32Array;
  down: Float32Array;
  bands: number;
  cells: number;
};

/**
 * One pass over the readable pixels of rows `from`–`to` (whole strips)
 * for two things. Each 32 px block's brightness and noise (from its flat
 * pixels, Immerkær's residual as `residualAt`; -1 with too few). And the
 * steps in 8 px segments: `across[band × width + x]` the mean step
 * between columns x − 1 and x over the 8 rows of `band`, `down[y × cells
 * + cell]` between rows y − 1 and y over the 8 columns of `cell`; NaN
 * with too few. A segment is the unit the grid's statistics count: one
 * block pair's boundary, whose steps share the two blocks' difference
 * and are not apart from one another. A strip holds whole bands and
 * blocks, so what each sums is summed as in one pass.
 */
export function stepRows({
  light,
  ok,
  flat,
  width,
  height,
  columns,
  across,
  down,
  noise,
  bright,
  from,
  to,
}: {
  light: Float32Array;
  ok: Mask;
  flat: Mask;
  width: number;
  height: number;
  columns: number;
  across: Float32Array;
  down: Float32Array;
  noise: Float32Array;
  bright: Float32Array;
  from: number;
  to: number;
}) {
  const cells = Math.ceil(width / GRID);
  const firstBand = from >> 3;
  const bandsHere = Math.ceil(to / GRID) - firstBand;
  const firstBlock = from / BLOCK;
  const blocksHere = (Math.ceil(to / BLOCK) - firstBlock) * columns;
  const acrossMany = new Uint8Array(bandsHere * width);
  const downMany = new Uint8Array((to - from) * cells);
  const total = new Float64Array(blocksHere);
  const many = new Uint32Array(blocksHere);
  const sum = new Float64Array(blocksHere);
  const read = new Uint32Array(blocksHere);
  for (let y = Math.max(1, from); y < to; y++) {
    const row = y * width;
    const band = (y >> 3) * width;
    const bandHere = ((y >> 3) - firstBand) * width;
    const blocks = (((y / BLOCK) | 0) - firstBlock) * columns;
    const inner = y < height - 1;
    for (let x = 1; x < width; x++) {
      const p = row + x;
      if (!ok[p]) continue;
      const v = light[p];
      if (ok[p - 1]) {
        across[band + x] += Math.abs(v - light[p - 1]);
        acrossMany[bandHere + x]++;
      }
      const up = p - width;
      if (ok[up]) {
        const cell = x >> 3;
        down[y * cells + cell] += Math.abs(v - light[up]);
        downMany[(y - from) * cells + cell]++;
      }
      if (!inner || x === width - 1) continue;
      const b = blocks + ((x / BLOCK) | 0);
      total[b] += v;
      many[b] += 1;
      if (!flat[p]) continue;
      const below = p + width;
      sum[b] += Math.abs(
        light[up - 1] -
          2 * light[up] +
          light[up + 1] -
          2 * (light[p - 1] - 2 * v + light[p + 1]) +
          light[below - 1] -
          2 * light[below] +
          light[below + 1],
      );
      read[b] += 1;
    }
  }
  const acrossFrom = firstBand * width;
  for (let i = 0; i < acrossMany.length; i++) {
    const at = acrossFrom + i;
    across[at] =
      acrossMany[i] >= SEGMENT_LEAST ? across[at] / acrossMany[i] : Number.NaN;
  }
  const downFrom = from * cells;
  for (let i = 0; i < downMany.length; i++) {
    const at = downFrom + i;
    down[at] =
      downMany[i] >= SEGMENT_LEAST ? down[at] / downMany[i] : Number.NaN;
  }
  for (let i = 0; i < blocksHere; i++) {
    const b = firstBlock * columns + i;
    bright[b] = many[i] ? total[i] / many[i] : 0;
    const bx = (b % columns) * BLOCK;
    const by = Math.floor(b / columns) * BLOCK;
    const size =
      (Math.min(width, bx + BLOCK) - bx) * (Math.min(height, by + BLOCK) - by);
    noise[b] = read[i] >= FLAT_LEAST * size ? deviationOf(sum[i], read[i]) : -1;
  }
}

/** `stepRows` as a task: each job reads its strips' rows and those either side, and writes its strips' bands, rows of cells and blocks. */
export const stepsTask = task('steps', stepRows, {
  reads: (j) =>
    [j.light, j.ok, j.flat].map((array) =>
      rowsPart(array, j.width, j.from - 1, j.to + 1),
    ),
  writes: (j) => {
    const cells = Math.ceil(j.width / GRID);
    const from = j.from / BLOCK;
    const to = Math.ceil(j.to / BLOCK);
    return [
      rowsPart(j.across, j.width, j.from / GRID, Math.ceil(j.to / GRID)),
      rowsPart(j.down, cells, j.from, j.to),
      rowsPart(j.noise, j.columns, from, to),
      rowsPart(j.bright, j.columns, from, to),
    ];
  },
});

/** The blocks' brightness and noise and the picture's steps (`stepRows`), a batch of strips. */
function* stepsPlan(reading: Reading, columns: number, rows: number) {
  const { width, height } = reading.picture;
  const { cut } = reading;
  const { light, readable: ok } = yield* reading.plans.pixels();
  const flat = yield* reading.plans.flat();
  const bands = Math.ceil(height / GRID);
  const cells = Math.ceil(width / GRID);
  const across = make(Float32Array, bands * width, cut);
  const down = make(Float32Array, height * cells, cut);
  const noise = make(Float32Array, columns * rows, cut);
  const bright = make(Float32Array, columns * rows, cut);
  yield batch(
    stepsTask,
    rangesOf(height, cut.bands, STRIP).map(([from, to]) => ({
      light,
      ok,
      flat,
      width,
      height,
      columns,
      across,
      down,
      noise,
      bright,
      from,
      to,
    })),
  );
  const segments: Segments = { across, down, bands, cells };
  return { noise, bright, segments };
}

/** A grid's lead (how much more the steps on it are than off it), its standard error, and the mean step there. */
type Lead = { lead: number; error: number; steps: number };

/** Room for the steps of `most` cells by phase, each way: what `phaseSteps` fills (windows of one size reuse it). */
function waysFor(most: number) {
  return [0, 1].map(() => ({
    lists: Array.from(
      { length: GRID },
      (): Float32Array => new Float32Array(most),
    ),
    counts: new Uint32Array(GRID),
    sum: 0,
    many: 0,
  }));
}

/**
 * The segments of cells `x0`–`x1` across and `y0`–`y1` down, by phase,
 * one pass: each way, each segment's step less the mean of the two beside
 * it in its band (left and right, or above and below). What a texture
 * adds to a step changes little from one column to the next, so it falls
 * out, even where the texture repeats near the grid's 8 px and the phases
 * would sample it unevenly; the grid's own step is left. And the mean of
 * all the steps: how much texture there is.
 * Each phase's list comes sorted when `sorted`: the picture's grid reads
 * the middles of every phase from them; a window reads one phase each way
 * and finds it by selection (`middleOf`).
 */
function phaseSteps(
  segments: Segments,
  width: number,
  height: number,
  [x0, y0, x1, y1]: [number, number, number, number],
  into = waysFor((y1 - y0) * (x1 - x0)),
  sorted = true,
) {
  const { across, down, cells } = segments;
  const ways = into;
  for (const way of ways) {
    way.counts.fill(0);
    way.sum = 0;
    way.many = 0;
  }
  const add = (
    way: (typeof ways)[number],
    phase: number,
    v: number,
    before: number,
    after: number,
  ) => {
    way.sum += v;
    way.many += 1;
    if (Number.isNaN(before) || Number.isNaN(after)) return;
    way.lists[phase][way.counts[phase]++] = v - (before + after) / 2;
  };
  for (let band = y0; band < y1; band++) {
    const row = band * width;
    const end = Math.min(width - 1, x1 * GRID);
    for (let x = Math.max(2, x0 * GRID); x < end; x++) {
      const v = across[row + x];
      if (Number.isNaN(v)) continue;
      add(ways[0], x & 7, v, across[row + x - 1], across[row + x + 1]);
    }
  }
  const end = Math.min(height - 1, y1 * GRID);
  for (let y = Math.max(2, y0 * GRID); y < end; y++) {
    for (let cell = x0; cell < x1; cell++) {
      const v = down[y * cells + cell];
      if (Number.isNaN(v)) continue;
      const before = down[(y - 1) * cells + cell];
      add(ways[1], y & 7, v, before, down[(y + 1) * cells + cell]);
    }
  }
  // Sorted, so the phases' middles are found among them (`sortedMiddle`)
  // without copying each phase's others together.
  if (!sorted) return ways;
  for (const way of ways) {
    way.lists.forEach((list, i) => {
      sortFloats(list.subarray(0, way.counts[i]));
    });
  }
  return ways;
}

/**
 * The median of the phases `takes` of a way's lists and 1.4826 times the
 * median distance from it: what `sortedMiddle` gives on them, found by
 * selection among their copies in `scratch`.
 */
function middleOf(
  way: ReturnType<typeof phaseSteps>[number],
  takes: (phase: number) => boolean,
  scratch: Float32Array,
): [number, number] {
  let n = 0;
  for (let i = 0; i < GRID; i++) {
    if (!takes(i)) continue;
    scratch.set(way.lists[i].subarray(0, way.counts[i]), n);
    n += way.counts[i];
  }
  const values = scratch.subarray(0, n);
  const middle = median(values);
  for (let i = 0; i < n; i++) values[i] = Math.abs(values[i] - middle);
  return [middle, 1.4826 * median(values)];
}

/**
 * How much the segments on `phase` lead the others (their medians, robust
 * to a few far off: a straight edge of the picture lying on the grid, a
 * horizon, a wall), its
 * standard error (a median's: 1.25 times a mean's) and the mean step;
 * null with under 8 on it. The phases either side are not among the
 * others: the steps beside theirs hold the grid's. From sorted lists,
 * or with `scratch` (room for all of a way's) by selection.
 */
function leadOf(
  way: ReturnType<typeof phaseSteps>[number],
  phase: number,
  scratch?: Float32Array,
): Lead | null {
  const isOff = (i: number) => (i - phase + GRID + 1) % GRID > 2;
  const on = way.counts[phase];
  let off = 0;
  for (let i = 0; i < GRID; i++) if (isOff(i)) off += way.counts[i];
  if (on < GRID || off < GRID) return null;
  const isOn = (i: number) => i === phase;
  const [[onMiddle, onSpread], [offMiddle, offSpread]] = scratch
    ? [middleOf(way, isOn, scratch), middleOf(way, isOff, scratch)]
    : [isOn, isOff].map((takes) => {
        const lists: Float32Array[] = [];
        for (let i = 0; i < GRID; i++) {
          if (takes(i)) lists.push(way.lists[i].subarray(0, way.counts[i]));
        }
        return sortedMiddle(lists);
      });
  return {
    lead: onMiddle - offMiddle,
    error: 1.25 * Math.sqrt(onSpread ** 2 / on + offSpread ** 2 / off),
    steps: way.sum / way.many,
  };
}

/** The two ways' leads as one: their mean, its error, their steps. */
const both = (a: Lead, d: Lead): Lead => ({
  lead: (a.lead + d.lead) / 2,
  error: Math.sqrt(a.error ** 2 + d.error ** 2) / 2,
  steps: (a.steps + d.steps) / 2,
});

/** The bands of a strip of the picture (`STRIP` rows): its steps are gathered a strip at a time. */
const STRIP_BANDS = STRIP / GRID;

/**
 * The whole picture's segments by phase (`phaseSteps`), gathered a strip
 * at a time from `from` to `to` (in strips): each phase's list in the
 * strips' order, and each way's steps summed in each strip and the
 * strips' sums added in order, so it is the same however the strips are
 * shared out.
 */
export function stripSteps({
  segments,
  width,
  height,
  from,
  to,
}: {
  segments: Segments;
  width: number;
  height: number;
  from: number;
  to: number;
}) {
  const room = waysFor(STRIP_BANDS * segments.cells);
  const out = [0, 1].map(() => ({
    lists: Array.from({ length: GRID }, () => [] as Float32Array[]),
    sums: new Float64Array(to - from),
    many: 0,
  }));
  for (let strip = from; strip < to; strip++) {
    const ways = phaseSteps(
      segments,
      width,
      height,
      [
        0,
        strip * STRIP_BANDS,
        segments.cells,
        Math.min(segments.bands, (strip + 1) * STRIP_BANDS),
      ],
      room,
      false,
    );
    ways.forEach((way, w) => {
      way.lists.forEach((list, phase) => {
        out[w].lists[phase].push(list.slice(0, way.counts[phase]));
      });
      out[w].sums[strip - from] = way.sum;
      out[w].many += way.many;
    });
  }
  return out.map(({ lists, sums, many }) => ({
    lists: lists.map((parts) => joined(parts, WHOLE)),
    sums,
    many,
  }));
}

/** What reads the segments of bands `from`–`to` reads: those bands across, and their rows down with the row either side. */
const segmentsRead = (segments: Segments, from: number, to: number) => [
  rowsPart(segments.across, segments.across.length / segments.bands, from, to),
  rowsPart(segments.down, segments.cells, from * GRID - 1, to * GRID + 1),
];

/** `stripSteps` as a task: each job reads its strips' segments (and the rows either side, down), and returns what it makes. */
export const stripStepsTask = task('stripSteps', stripSteps, {
  reads: (j) =>
    segmentsRead(j.segments, j.from * STRIP_BANDS, j.to * STRIP_BANDS),
  writes: returnsOnly,
});

/** `parts` one after another, on shared memory when the work is cut for workers. */
function joined(parts: Float32Array[], cut: Cut) {
  let length = 0;
  for (const part of parts) length += part.length;
  const all = make(Float32Array, length, cut);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** `list` sorted in place (`sortFloats`): a worker's sort of one of the grid's lists. */
export const sortList = (list: Float32Array) => {
  sortFloats(list);
};

/** `sortList` as a task: each job reads and writes its list. */
export const sortTask = task('sort', sortList, {
  reads: (list) => [allOf(list)],
  writes: (list) => [allOf(list)],
});

/** The picture's JPEG grid: the phase each way whose segments lead most, when it surely leads. */
function* gridPlan(
  reading: Reading,
  segments: Segments,
): Plan<{ px: number; py: number; a: Lead; d: Lead } | null> {
  const { width, height } = reading.picture;
  const { cut } = reading;
  const strips = Math.ceil(segments.bands / STRIP_BANDS);
  const parts = (yield batch(
    stripStepsTask,
    rangesOf(strips, cut.bands).map(([from, to]) => ({
      segments,
      width,
      height,
      from,
      to,
    })),
  )) as ReturnType<typeof stripSteps>[];
  const gathered = [0, 1].map((w) => {
    let sum = 0;
    let many = 0;
    for (const part of parts) {
      for (const each of part[w].sums) sum += each;
      many += part[w].many;
    }
    const lists = Array.from({ length: GRID }, (_, phase) =>
      joined(
        parts.map((part) => part[w].lists[phase]),
        cut,
      ),
    );
    return { lists, sum, many };
  });
  yield batch(
    sortTask,
    gathered.flatMap(({ lists }) => lists),
  );
  const ways = gathered.map(({ lists, sum, many }) => {
    return {
      lists,
      counts: Uint32Array.from(lists, (list) => list.length),
      sum,
      many,
    };
  });
  /** The phase whose segments lead most, and its lead. */
  const bestOf = (way: (typeof ways)[number]) => {
    let best: { phase: number; lead: Lead } | null = null;
    for (let phase = 0; phase < GRID; phase++) {
      const lead = leadOf(way, phase);
      if (lead && (!best || lead.lead > best.lead.lead)) best = { phase, lead };
    }
    return best;
  };
  const a = bestOf(ways[0]);
  const d = bestOf(ways[1]);
  const sure = (lead: Lead) =>
    lead.steps > 0 &&
    lead.lead / lead.steps >= GRID_LEAST &&
    lead.lead >= GRID_SURE * lead.error;
  return a && d && sure(a.lead) && sure(d.lead)
    ? { px: a.phase, py: d.phase, a: a.lead, d: d.lead }
    : null;
}

/**
 * A share 0–1 to a hundredth, never 0 when there is some: a few windows
 * of a large picture are still somewhere a paste would show.
 */
export const shareOf = (share: number) =>
  share > 0 ? Math.max(0.01, Math.round(share * 100) / 100) : 0;

/**
 * One window's grid against its neighbours' of a like texture (their
 * leads and errors, reordered): what they show is their median, its error
 * about 1.25 ÷ √m of theirs. Null when it cannot be judged: under four
 * neighbours (so one odd one, a touched one, does not set it), or their
 * grid not surely there (lost in their texture, they show nothing to
 * lose). Else whether a window that lost all of it would be sure (`z`
 * errors under), and how much it lost (%, 0 when not under half of what
 * they show, or not surely).
 */
export function judgeWindow(
  own: { lead: number; error: number },
  leads: Float32Array,
  errors: Float32Array,
  z: number,
): { sure: boolean; lost: number } | null {
  const many = leads.length;
  if (many < 4) return null;
  const expected = median(leads);
  const expectedError = (1.25 * median(errors)) / Math.sqrt(many);
  if (expected < GRID_SURE * expectedError) return null;
  const error = Math.hypot(own.error, expectedError);
  const lost =
    own.lead < GRID_LOST * expected && expected - own.lead >= z * error;
  return {
    sure: expected > 0 && expected >= z * error,
    lost: lost ? Math.max(1, (1 - Math.max(0, own.lead) / expected) * 100) : 0,
  };
}

/**
 * The windows where the grid was lost: each window's lead against what
 * its neighbours of a like texture show (their median), under half of it
 * and surely so (by its error and the median's), the bar raised for the
 * number of windows so an untouched picture shows a place once in a
 * hundred. Each such window's amount; and how much of the picture (0–1
 * of its cells) is in windows that would be found had they lost all of
 * it: not those with too few steps or neighbours, nor those whose
 * neighbours' grid is unsure, nor where the grid is too faint for even
 * all of it gone to be sure.
 */
/** How many windows there are across and down. */
function windowsOf(segments: Segments) {
  return {
    columns: Math.max(1, Math.ceil((segments.cells - WINDOW) / STRIDE) + 1),
    rows: Math.max(1, Math.ceil((segments.bands - WINDOW) / STRIDE) + 1),
  };
}

/** Window `w`'s cells, the last flush with the picture's edge, so each is whole. */
function spanOf(
  segments: Segments,
  columns: number,
  w: number,
): [number, number, number, number] {
  const wx = w % columns;
  const wy = (w - wx) / columns;
  const x0 = Math.max(0, Math.min(wx * STRIDE, segments.cells - WINDOW));
  const y0 = Math.max(0, Math.min(wy * STRIDE, segments.bands - WINDOW));
  return [
    x0,
    y0,
    Math.min(segments.cells, x0 + WINDOW),
    Math.min(segments.bands, y0 + WINDOW),
  ];
}

/**
 * Windows `from`–`to`'s leads on the grid's phases `px` and `py`: three
 * numbers each (lead, error, steps), NaN where it is not read (too few
 * steps on it, or too flat).
 */
export function windowLeads({
  segments,
  width,
  height,
  px,
  py,
  columns,
  from,
  to,
}: {
  segments: Segments;
  width: number;
  height: number;
  px: number;
  py: number;
  columns: number;
  from: number;
  to: number;
}) {
  const out = new Float64Array(3 * (to - from)).fill(Number.NaN);
  const room = waysFor(WINDOW * WINDOW);
  const scratch = new Float32Array(GRID * WINDOW * WINDOW);
  for (let w = from; w < to; w++) {
    const span = spanOf(segments, columns, w);
    const [a, d] = phaseSteps(segments, width, height, span, room, false);
    const la = leadOf(a, px, scratch);
    const ld = leadOf(d, py, scratch);
    const lead = la && ld ? both(la, ld) : null;
    if (!lead || !(lead.steps >= STEP_FLOOR)) continue;
    out.set([lead.lead, lead.error, lead.steps], 3 * (w - from));
  }
  return out;
}

/** `windowLeads` as a task: each job reads its windows' segments, and returns what it makes. */
export const windowsTask = task('windows', windowLeads, {
  reads: (j) =>
    segmentsRead(
      j.segments,
      spanOf(j.segments, j.columns, j.from)[1],
      spanOf(j.segments, j.columns, j.to - 1)[3],
    ),
  writes: returnsOnly,
});

function* lostGridPlan(
  reading: Reading,
  segments: Segments,
  px: number,
  py: number,
): Plan<{
  lost: { span: [number, number, number, number]; amount: number }[];
  judged: number;
}> {
  const { width, height } = reading.picture;
  const { columns, rows } = windowsOf(segments);
  const all = columns * rows;
  const parts = (yield batch(
    windowsTask,
    rangesOf(all, reading.cut.bands).map(([from, to]) => ({
      segments,
      width,
      height,
      px,
      py,
      columns,
      from,
      to,
    })),
  )) as Float64Array[];
  const leads: (Lead | null)[] = [];
  for (const part of parts) {
    for (let i = 0; i < part.length; i += 3) {
      leads.push(
        Number.isNaN(part[i])
          ? null
          : { lead: part[i], error: part[i + 1], steps: part[i + 2] },
      );
    }
  }
  const spans = Array.from({ length: all }, (_, w) =>
    spanOf(segments, columns, w),
  );
  const read = leads.filter(Boolean).length;
  const z = upperQuantile(GRID_FALSE / Math.max(1, read));
  const lost: { span: [number, number, number, number]; amount: number }[] = [];
  const judged = new Uint8Array(segments.cells * segments.bands);
  const near = new Float32Array((2 * AROUND + 1) ** 2);
  const errors = new Float32Array(near.length);
  for (let w = 0; w < leads.length; w++) {
    const own = leads[w];
    if (!own) continue;
    const wx = w % columns;
    const wy = (w - wx) / columns;
    let many = 0;
    for (let y = wy - AROUND; y <= wy + AROUND; y++) {
      for (let x = wx - AROUND; x <= wx + AROUND; x++) {
        if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
        // Not those it overlaps: they share what it holds.
        if (Math.abs(x - wx) <= 1 && Math.abs(y - wy) <= 1) continue;
        const other = leads[y * columns + x];
        if (!other) continue;
        if (other.steps > own.steps * SAME_STEPS) continue;
        if (own.steps > other.steps * SAME_STEPS) continue;
        near[many] = other.lead;
        errors[many] = other.error;
        many += 1;
      }
    }
    const judgement = judgeWindow(
      own,
      near.subarray(0, many),
      errors.subarray(0, many),
      z,
    );
    if (!judgement) continue;
    if (judgement.sure) {
      const [x0, y0, x1, y1] = spans[w];
      for (let y = y0; y < y1; y++) {
        judged.fill(1, y * segments.cells + x0, y * segments.cells + x1);
      }
    }
    if (judgement.lost) lost.push({ span: spans[w], amount: judgement.lost });
  }
  let many = 0;
  for (let i = 0; i < judged.length; i++) many += judged[i];
  return { lost, judged: many / Math.max(1, judged.length) };
}

/**
 * Where `picture` was touched, without the picture before. Noise: blocks
 * of 32 px whose noise (read in their flat pixels, clipped and
 * transparent ones left out) is more than twice or under half that of the
 * blocks around them of a like brightness. Detail: parts whose detail is
 * over 40 % under that of their neighbours of their kind, only with
 * `kinds` (`detailMatch`); without them a sky or a soft background would
 * read as touched, so it is not judged. Grid, when the picture carries a
 * JPEG grid: 128 px windows (64 px apart) where under half of what their
 * neighbours of a like texture show is left, and surely so, counted in
 * the 8 px segments along the cells' sides. A paste can show only when
 * it covers over half a window, so it must be at least about 91 px
 * across where it lines up with one and 123 px wherever it falls; at
 * those sizes it shows where the grid is clear (quality 85), and may not
 * where it is fainter. With no grid (not a JPEG, resized, or of
 * quality about 95 and over) it is not judged, and `notJudged` says so;
 * `gridJudged` is how much of the picture a paste would show in, and
 * with a grid too faint for any (or a picture too small for windows to
 * have neighbours) `notJudged` says that.
 * Touching places are joined; each says which tells it has. A problem
 * when the bytes or the kinds are not the picture's size.
 */
export function findTells(
  picture: Pixels,
  options: { kinds?: Uint16Array } = {},
): Tells | MeasureProblem {
  const problem = sizeProblem(picture, { kinds: options.kinds });
  if (problem) return problem;
  return tellsOf(readingOf(picture), options.kinds);
}

/** `findTells` of a whole picture's reading, which other measures share. */
export function tellsOf(reading: Reading, kinds?: Uint16Array): Tells {
  return runPlan(tellsPlan(reading, kinds));
}

/** `findTells` with `runner`'s workers: the picture read in its pieces. */
export async function tellsOn(
  picture: Pixels,
  options: { kinds?: Uint16Array },
  runner: Runner,
): Promise<Tells | MeasureProblem> {
  const problem = sizeProblem(picture, { kinds: options.kinds });
  if (problem) return problem;
  const reading = readingOf(picture, undefined, runner);
  return runPlanOn(tellsPlan(reading, options.kinds), runner);
}

/** `tellsOf` as a plan. */
export function* tellsPlan(reading: Reading, kinds?: Uint16Array): Plan<Tells> {
  const { width, height } = reading.picture;
  const columns = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  const n = columns * rows;
  const flags: Record<Tell, Float32Array> = {
    noise: new Float32Array(n),
    detail: new Float32Array(n),
    grid: new Float32Array(n),
  };
  const notJudged: Tells['notJudged'] = {};
  // Noise: each block against those around it of a like brightness.
  const { noise, bright, segments } = yield* stepsPlan(reading, columns, rows);
  const span = 4;
  const list = new Float32Array((2 * span + 1) ** 2);
  for (let b = 0; b < n; b++) {
    if (noise[b] < 0) continue;
    const bx = b % columns;
    const by = Math.floor(b / columns);
    let many = 0;
    for (let y = by - span; y <= by + span; y++) {
      for (let x = bx - span; x <= bx + span; x++) {
        if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
        if (Math.abs(x - bx) <= 1 && Math.abs(y - by) <= 1) continue;
        const o = y * columns + x;
        if (noise[o] >= 0 && Math.abs(bright[o] - bright[b]) <= SAME_LIGHT) {
          list[many++] = noise[o];
        }
      }
    }
    // Four or more, so one odd neighbour does not set what is expected;
    // next to no noise anywhere around (a clean render) has none to keep.
    if (many < 4) continue;
    const expected = median(list.subarray(0, many));
    if (expected < 0.5 / 255) continue;
    const share = noise[b] / expected;
    if (share < 1 / NOISE_OFF) flags.noise[b] = (1 - share) * 100;
    else if (share > NOISE_OFF) {
      flags.noise[b] = Math.min(999, (share - 1) * 100);
    }
  }
  // Detail: the weak parts, on these blocks; only against their own kind.
  if (kinds) {
    const detail = yield* detailWholePlan(reading, kinds);
    for (const { area, amount } of [
      ...detail.fine.weak,
      ...detail.middle.weak,
    ]) {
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
  } else {
    notJudged.detail =
      'detail is judged against its own kind: give kinds or a part';
  }
  // The JPEG grid: the picture's, then each window's against its own.
  const found = yield* gridPlan(reading, segments);
  const grid = found
    ? {
        x: found.px,
        y: found.py,
        strength:
          Math.round(
            Math.min(
              found.a.lead / found.a.steps,
              found.d.lead / found.d.steps,
            ) * 100,
          ) / 100,
      }
    : null;
  if (!found) {
    notJudged.grid =
      'no JPEG grid to lose: not a JPEG, resized, or of quality about 95 and over';
  }
  let gridJudged: number | null = null;
  if (found) {
    const { lost, judged } = yield* lostGridPlan(
      reading,
      segments,
      found.px,
      found.py,
    );
    gridJudged = shareOf(judged);
    if (!judged) {
      notJudged.grid =
        'no part can show a paste by the grid it lost: the grid is too faint, or the picture too small';
    }
    for (const { span: cells, amount } of lost) {
      // The blocks the window's cells are in.
      const [x0, y0, x1, y1] = cells.map((cell) => (cell * GRID) / BLOCK);
      for (let y = Math.floor(y0); y < Math.min(rows, Math.ceil(y1)); y++) {
        for (
          let x = Math.floor(x0);
          x < Math.min(columns, Math.ceil(x1));
          x++
        ) {
          const b = y * columns + x;
          flags.grid[b] = Math.max(flags.grid[b], amount);
        }
      }
    }
  }
  const any = new Float32Array(n);
  for (let b = 0; b < n; b++) {
    any[b] = Math.max(flags.noise[b], flags.detail[b], flags.grid[b]);
  }
  const places = regionsOf(any, columns, rows, BLOCK, width, height, 1).map(
    (place) => ({
      ...regionOnly(place),
      by: (Object.keys(flags) as Tell[]).filter((tell) =>
        place.blocks.some((b) => flags[tell][b] > 0),
      ),
    }),
  );
  return { places, grid, gridJudged, notJudged };
}
