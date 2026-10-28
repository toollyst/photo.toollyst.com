// Whether the straight lines around a part of a picture go on through it:
// a rail, a curb, a lane line, a wall's edge. One that comes out of the
// part shifted, goes into it and never comes out, or comes out but is gone
// inside, is what a viewer's eye catches first. Found from the edges just
// around the part (a Hough transform), then on each side the edge itself,
// read from the picture as far past the part as it is wide, fitted with a
// straight line and the two met in the part's middle. Pure; what it takes
// is in scales.ts.

import type { Pixels } from '@photo/engine';
import {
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
  task,
} from './runner';
import {
  type Box,
  blurPlan,
  type Mask,
  type MeasureProblem,
  maskBox,
  median,
  type PartReading,
  partReading,
  type Reading,
  sizeProblem,
} from './scales';

/** The least gradient (lightness a pixel, of the 3 × 3 mean, a blur of σ ≈ 0.82) an edge has: about five levels of 255 a pixel, over what grain leaves. */
const EDGE = 0.02;
/** How far (degrees) an edge's own direction may be from the line's to count for it: what a straight edge's pixels wander by. */
const TURN = 8;
/**
 * How far across a line (pixels) its edge is looked for on each side,
 * before looking further for a side that is not there. Distances here are
 * in the picture's own pixels: the measures take a crop at the original
 * resolution, where a line one or two pixels off is what a retoucher sees
 * at 100 %, whatever the picture's size.
 */
const SHIFT = 6;
/** A line whose sides meet this many pixels apart (or more) is shifted: two pixels, the least a line's step shows at 100 %. */
const SHIFT_LEAST = 2;
/**
 * How many standard errors (normal) a break is past chance, to be said:
 * once in a thousand either way. A shift, its sides this many of its
 * errors apart (`apartError`, as Student's t with its degrees of freedom:
 * `sureFor`), so a line on texture is not said to be shifted by where the
 * texture puts its edge; an end or a line missing inside, its edge found
 * on this many fewer of the steps where it is gone (`surelyFewer`, one
 * way), so a faint line not quite found is not said to be gone. One
 * verdict each line, from the try that read most of it, so a line found
 * many times is judged once.
 */
const SURE = 3.29;
/**
 * A side's least share of the ring's reach on the line holding its edge,
 * to count as there: under half, so a side crossed or in shadow for part
 * of the way still counts; at the least reach (16 px) still six points on
 * one straight line, which texture alone seldom makes.
 */
const SIDE = 0.4;
/**
 * And a side's least share of the steps it is read on (`sideLength`) that
 * hold its line: an edge of texture makes a straight line by chance on a
 * fifth of them at most, a line on that texture on a third or more.
 */
const HOLDS = 0.25;
/** A side is read from this many pixels past the part: nearer, the part's edge (a fill blending in, the step itself) is still in the 3 × 3 mean and the Sobel. */
const BLEND = 3;
/**
 * The most (pixels) a side's edge may stray from the straight line fitted
 * to it and still be that line: a straight edge's measured place wanders
 * under a pixel with rounding and grain, and half a pixel more when soft.
 */
const STRAY = 1.5;
/**
 * The least share of the line inside the part that must be an edge for it
 * to go on through: a line kept through a fill for most of the way goes
 * on where grain or a shadow breaks it; under half, most of it was wiped.
 */
const THROUGH = 0.5;
/**
 * A side found far off is that line's only when its edge is about as
 * strong as the other side's, within this many times either way: one
 * edge's contrast keeps within about a third along a few dozen pixels
 * outside the part; twice or half is another edge.
 */
const LIKE = 2;

/**
 * How far past the part a line's sides are read: about as far as the
 * part is wide, so each side is about half the way from one side's
 * middle to the other's, and the slope it reads carries little across the
 * part; at least the ring's reach.
 */
const sideLength = (box: Box, reach: number) =>
  Math.max(reach, Math.max(box.width, box.height));

export type LineBreak = {
  /**
   * `shifted`: it comes out of the part off its line; `ends`: it goes in
   * and does not come out where the picture goes on; `missing`: it comes
   * out right but is gone inside.
   */
  kind: 'shifted' | 'ends' | 'missing';
  /** The line's direction in degrees: 0 across, 90 down. */
  angle: number;
  /** Where it goes into the part and where it would come out, 0–1. */
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** `shifted`: by how many pixels, across the line, in the part's middle. */
  offset?: number;
};

type Edges = { strength: Float32Array; angle: Float32Array };

/** What a try at a line found: a break, or that it goes on, or not surely either; on one side or both; and how many steps of it held. */
type Verdict = Omit<LineBreak, 'kind'> & {
  kind: LineBreak['kind'] | 'goes on' | 'unsure';
  sides: 1 | 2;
  weight: number;
};

/**
 * Rows `from`–`to` of each pixel's edge strength (0 under `EDGE`) and its
 * gradient's direction (0–360°, toward the lighter side), by Sobel on
 * `v`, the 3 × 3 mean of the lightness: the two edges of a thin line face
 * apart, so each is followed as its own. None where the picture is under
 * half opaque.
 */
export function edgeRows({
  v,
  seen,
  width,
  height,
  strength,
  angle,
  from,
  to,
}: {
  v: Float32Array;
  seen: Mask;
  width: number;
  height: number;
  strength: Float32Array;
  angle: Float32Array;
  from: number;
  to: number;
}) {
  const least = (EDGE * 8) ** 2;
  for (let y = Math.max(1, from); y < Math.min(height - 1, to); y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (!seen[p]) continue;
      const a = v[p - width - 1];
      const b = v[p - width + 1];
      const c = v[p + width - 1];
      const d = v[p + width + 1];
      // Eight times Sobel's gradient, divided out once it is an edge.
      const gx = b + 2 * v[p + 1] + d - a - 2 * v[p - 1] - c;
      const gy = c + 2 * v[p + width] + d - a - 2 * v[p - width] - b;
      const size = gx * gx + gy * gy;
      if (size < least) continue;
      strength[p] = Math.sqrt(size) / 8;
      angle[p] = ((Math.atan2(gy, gx) * 180) / Math.PI + 360) % 360;
    }
  }
}

/** `edgeRows` as a task: each job reads its rows and those either side, and writes its rows of both. */
export const edgesTask = task('edges', edgeRows, {
  reads: (j) => [
    rowsPart(j.v, j.width, j.from - 1, j.to + 1),
    rowsPart(j.seen, j.width, j.from, j.to),
  ],
  writes: (j) =>
    [j.strength, j.angle].map((array) =>
      rowsPart(array, j.width, j.from, j.to),
    ),
});

/** Each pixel's edge (`edgeRows`), on the 3 × 3 mean of the seen pixels' lightness. */
function* edgesPlan(reading: Reading): Plan<Edges> {
  const { width, height } = reading.picture;
  const { cut } = reading;
  const { light, seen } = yield* reading.plans.pixels();
  const half = yield* reading.plans.half();
  const v = yield* blurPlan(
    light,
    width,
    height,
    [1],
    half.all ? undefined : seen,
    cut,
  );
  const strength = make(Float32Array, width * height, cut);
  const angle = make(Float32Array, width * height, cut);
  yield batch(
    edgesTask,
    rangesOf(height, cut.bands).map(([from, to]) => ({
      v,
      seen,
      width,
      height,
      strength,
      angle,
      from,
      to,
    })),
  );
  return { strength, angle };
}

/**
 * How many of a side's steps along the ring's reach are scanned across to
 * count where lines are (`acrossCounts`): the gap between a row's lines,
 * and where a side shifted far is, need no more; a picture's reach is
 * 200 px at 24 MP.
 */
const SCANNED = 48;

/** The side of the tiles `edgeReader` works out a picture's edges in. */
const TILE = 32;

/**
 * Each pixel's edge as `edgeRows` makes it (on the 3 × 3 mean of the seen
 * pixels' lightness, the picture's border held), worked out in tiles of
 * `TILE` px where they are first asked for: a line's sides are read far
 * past the part, but only along it. The strength, 0 under `EDGE`, and the
 * direction, at (x, y) of `picture`.
 */
function edgeReader({ width, height, data }: Pixels) {
  const tiles: Float32Array[] = [];
  const least = (EDGE * 8) ** 2;
  const round = TILE + 4;
  const mean = TILE + 2;
  const light = new Float32Array(round * round);
  const seen = new Uint8Array(round * round);
  const v = new Float32Array(mean * mean);
  const rowSum = new Float64Array(round * mean);
  const rowMany = new Uint8Array(round * mean);
  const work = (tx: number, ty: number) => {
    const [x0, y0] = [tx * TILE, ty * TILE];
    for (let j = 0; j < round; j++) {
      const y = Math.min(height - 1, Math.max(0, y0 - 2 + j));
      for (let i = 0; i < round; i++) {
        const x = Math.min(width - 1, Math.max(0, x0 - 2 + i));
        const k = (y * width + x) * 4;
        light[j * round + i] =
          (0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]) /
          255;
        seen[j * round + i] = data[k + 3] >= 128 ? 1 : 0;
      }
    }
    // Each row's sums of three across, then three of those down.
    for (let j = 0; j < round; j++) {
      for (let i = 0; i < mean; i++) {
        const k = j * round + i;
        rowSum[j * mean + i] =
          light[k] * seen[k] +
          light[k + 1] * seen[k + 1] +
          light[k + 2] * seen[k + 2];
        rowMany[j * mean + i] = seen[k] + seen[k + 1] + seen[k + 2];
      }
    }
    for (let j = 0; j < mean; j++) {
      for (let i = 0; i < mean; i++) {
        const k = j * mean + i;
        const sum = rowSum[k] + rowSum[k + mean] + rowSum[k + 2 * mean];
        const many = rowMany[k] + rowMany[k + mean] + rowMany[k + 2 * mean];
        v[k] = many ? sum / many : light[(j + 1) * round + i + 1];
      }
    }
    const edges = new Float32Array(TILE * TILE * 2);
    for (let j = 0; j < TILE; j++) {
      const y = y0 + j;
      if (y < 1 || y >= height - 1) continue;
      for (let i = 0; i < TILE; i++) {
        const x = x0 + i;
        if (x < 1 || x >= width - 1 || !seen[(j + 2) * round + i + 2]) continue;
        const p = (j + 1) * mean + i + 1;
        const a = v[p - mean - 1];
        const b = v[p - mean + 1];
        const c = v[p + mean - 1];
        const d = v[p + mean + 1];
        const gx = b + 2 * v[p + 1] + d - a - 2 * v[p - 1] - c;
        const gy = c + 2 * v[p + mean] + d - a - 2 * v[p - mean] - b;
        const size = gx * gx + gy * gy;
        if (size < least) continue;
        edges[(j * TILE + i) * 2] = Math.sqrt(size) / 8;
        edges[(j * TILE + i) * 2 + 1] =
          ((Math.atan2(gy, gx) * 180) / Math.PI + 360) % 360;
      }
    }
    return edges;
  };
  const across = Math.ceil(width / TILE);
  let last = -1;
  let edges: Float32Array = new Float32Array(0);
  /** The strength at (x, y), a pixel inside the picture, of an edge facing `theta` (±`TURN`); 0 when none does. */
  return (x: number, y: number, theta: number) => {
    const [tx, ty] = [Math.floor(x / TILE), Math.floor(y / TILE)];
    const key = ty * across + tx;
    if (key !== last) {
      tiles[key] ??= work(tx, ty);
      edges = tiles[key];
      last = key;
    }
    const at = ((y - ty * TILE) * TILE + x - tx * TILE) * 2;
    return edges[at] >= EDGE && turnBetween(edges[at + 1], theta, 360) <= TURN
      ? edges[at]
      : 0;
  };
}

/** The turn between two directions, `round` 180 for lines, 360 for edges facing one way. */
const turnBetween = (a: number, b: number, round = 180) => {
  const d = Math.abs(a - b) % round;
  return Math.min(d, round - d);
};

/** A Hough line: the direction its edges face (0–360°), its distance from the corner along it, and its votes. */
type Voted = { theta: number; rho: number; votes: number };

/**
 * The votes of the ring's edges (in `box`, the ring's bounds) for the
 * lines of directions `from`–`to` (whole degrees; each edge for its own
 * direction and `TURN` either side, as far as a side's edge is followed:
 * on texture a faint edge's direction wanders), each line's distance from
 * the box's corner, counted with those a pixel either side of it into
 * `near` (`span` distances each, from −`diagonal`, the box's): an edge's
 * place is known to about a pixel, and rounding splits a line's votes
 * between two distances. Whole numbers, so the same however the
 * directions are shared out.
 */
export function voteRows({
  strength,
  angle,
  ring,
  width,
  box,
  diagonal,
  near,
  from,
  to,
}: {
  strength: Float32Array;
  angle: Float32Array;
  ring: Mask;
  width: number;
  box: Box;
  diagonal: number;
  near: Float32Array;
  from: number;
  to: number;
}) {
  const span = diagonal * 2 + 1;
  const votes = new Float32Array((to - from) * span);
  const cos = Float64Array.from({ length: 360 }, (_, t) =>
    Math.cos((t * Math.PI) / 180),
  );
  const sin = Float64Array.from({ length: 360 }, (_, t) =>
    Math.sin((t * Math.PI) / 180),
  );
  for (let y = 0; y < box.height; y++) {
    for (let x = 0; x < box.width; x++) {
      const p = (box.y + y) * width + box.x + x;
      if (!ring[p] || !strength[p]) continue;
      const own = Math.round(angle[p]);
      for (let t = own - TURN; t <= own + TURN; t++) {
        const theta = (t + 360) % 360;
        if (theta < from || theta >= to) continue;
        const rho = Math.round(x * cos[theta] + y * sin[theta]) + diagonal;
        votes[(theta - from) * span + rho] += 1;
      }
    }
  }
  for (let theta = from; theta < to; theta++) {
    const here = (theta - from) * span;
    const row = theta * span;
    for (let rho = 1; rho < span - 1; rho++) {
      near[row + rho] =
        votes[here + rho - 1] + votes[here + rho] + votes[here + rho + 1];
    }
  }
}

/** `voteRows` as a task: each job reads every edge of the ring (the rows of its box), and writes its directions. */
export const votesTask = task('votes', voteRows, {
  reads: (j) =>
    [j.strength, j.angle, j.ring].map((array) =>
      rowsPart(array, j.width, j.box.y, j.box.y + j.box.height),
    ),
  writes: (j) => [rowsPart(j.near, j.diagonal * 2 + 1, j.from, j.to)],
});

/** The lines of directions `from`–`to` with `least` votes or more (`near`) that none within 3° and 5 px has more of: ties go to the first, so a flat top is one peak. */
export function peakRows({
  near,
  diagonal,
  least,
  from,
  to,
}: {
  near: Float32Array;
  diagonal: number;
  least: number;
  from: number;
  to: number;
}): Voted[] {
  const span = diagonal * 2 + 1;
  const found: Voted[] = [];
  for (let theta = from; theta < to; theta++) {
    for (let rho = 0; rho < span; rho++) {
      const v = near[theta * span + rho];
      if (v < least) continue;
      let peak = true;
      for (let dt = -3; dt <= 3 && peak; dt++) {
        for (let dr = -5; dr <= 5; dr++) {
          if (!dt && !dr) continue;
          const t = (theta + dt + 360) % 360;
          const r = rho + dr;
          if (r < 0 || r >= span) continue;
          const other = near[t * span + r];
          if (other > v || (other === v && (dt < 0 || (!dt && dr < 0)))) {
            peak = false;
            break;
          }
        }
      }
      if (peak) found.push({ theta, rho: rho - diagonal, votes: v });
    }
  }
  return found;
}

/** `peakRows` as a task: each job reads its directions and 3° either side (round 360°), and returns what it finds. */
export const peaksTask = task('peaks', peakRows, {
  reads: (j) => {
    const span = j.diagonal * 2 + 1;
    const [from, to] = [j.from - 3, j.to + 3];
    return [
      rowsPart(j.near, span, from, to),
      ...(from < 0 ? [rowsPart(j.near, span, 360 + from, 360)] : []),
      ...(to > 360 ? [rowsPart(j.near, span, 0, to - 360)] : []),
    ];
  },
  writes: returnsOnly,
});

/**
 * The strongest lines (the direction their edges face, 0–360°, and their
 * distance from the corner along it) the ring's edges vote for: voted in
 * the ring's bounds, so as many distances as the ring is across, however
 * much further the sides are read.
 */
function* houghPlan(
  edges: Edges,
  ring: Mask,
  width: number,
  height: number,
  least: number,
  cut: Cut,
): Plan<Voted[]> {
  const box = maskBox(ring, width, height);
  if (!box) return [];
  const diagonal = Math.ceil(Math.hypot(box.width, box.height));
  const near = make(Float32Array, 360 * (diagonal * 2 + 1), cut);
  const turns = rangesOf(360, cut.bands);
  yield batch(
    votesTask,
    turns.map(([from, to]) => ({
      ...edges,
      ring,
      width,
      box,
      diagonal,
      near,
      from,
      to,
    })),
  );
  const found = (yield batch(
    peaksTask,
    turns.map(([from, to]) => ({ near, diagonal, least, from, to })),
  )) as Voted[][];
  // The directions' in order: the sort keeps the order of equal votes.
  // Each line's distance from the box's corner, then from the crop's.
  return found
    .flat()
    .sort((a, b) => b.votes - a.votes)
    .slice(0, 32)
    .map(({ theta, rho, votes }) => {
      const r = (theta * Math.PI) / 180;
      return {
        theta,
        rho: rho + box.x * Math.cos(r) + box.y * Math.sin(r),
        votes,
      };
    });
}

/** Points along the Hough line: (t, how far across it, in pixels). */
type Points = [number, number][];

/**
 * A group's slope is read from the pairs of its points this many apart in
 * its list, or a multiple of it: every pair up to 64 points, and past
 * that every point in about 32 pairs (Theil and Sen's slope over every
 * pair costs the square of the points, a ring's reach across, longer the
 * larger the picture).
 */
const PAIRS_EACH = 64;

/**
 * Straight lines through groups of points, all with one slope (each group
 * its own place): the two sides of one straight line head the same way,
 * and the slope read over both is steadier than either side's alone. The
 * slope is the median of the slopes between pairs of a group's points
 * two or more pixels apart (`PAIRS_EACH`), and each place the median of
 * its points' (Theil and Sen's), so a few points off the line do not tip
 * it. Every point is in as many pairs, at every distance a multiple of
 * the step: what ripple is left in an edge's measured place as it
 * crosses the pixels is not sampled at one phase. A line 3 or 5 px wide
 * at any angle, 110 levels darker than a grey with grain (deviation 4),
 * through a part 600 px across, its sides 300–428 px from the part's
 * middle (a 2560 px picture), is read there within 0.3 px of its place;
 * 25 levels darker, within 0.6 px (its sides' flanks are under `EDGE`,
 * so their places are read less exactly). Each group's offset at t.
 */
function fitLines(groups: Points[]): ((t: number) => number)[] {
  const slopes: number[] = [];
  for (const points of groups) {
    const n = points.length;
    const step = Math.ceil(n / PAIRS_EACH);
    for (let i = 0; i < n; i++) {
      for (let j = i + step; j < n; j += step) {
        const run = points[j][0] - points[i][0];
        if (Math.abs(run) >= 2) {
          slopes.push((points[j][1] - points[i][1]) / run);
        }
      }
    }
  }
  const slope = median(slopes);
  return groups.map((points) => {
    const place = median(points.map(([t, o]) => o - slope * t));
    return (t: number) => place + slope * t;
  });
}

/**
 * How many of a side's steps the blocks it is cut into for `apartError`
 * are: a side's place wanders together over a few pixels on texture, and
 * each block's mean place is about apart from the next's.
 */
const BLOCKS = 8;

/**
 * The standard error of how far apart two sides' lines (one slope) are in
 * the part's middle, and its degrees of freedom: each side cut into
 * `BLOCKS` along its length, the mean place of each block's points (three
 * or more), and those fitted by least squares with one slope and a place
 * for each side. What the blocks' places stray from their fit is the
 * error; so how a side's edge wanders on texture, and the slope it reads
 * from it, shows, and carries across the part (the lever between the
 * sides). Null with fewer than two blocks a side, or six degrees of
 * freedom (`sureFor` is not exact under them).
 */
function apartError(
  groups: [Points, Points],
): { error: number; free: number } | null {
  const blocks = groups.map((points) => {
    const ts = points.map(([t]) => t);
    const [first, last] = [Math.min(...ts), Math.max(...ts)];
    const size = (last - first + 1) / BLOCKS;
    const sums = Array.from({ length: BLOCKS }, () => [0, 0, 0]);
    for (const [t, o] of points) {
      const sum = sums[Math.min(BLOCKS - 1, Math.floor((t - first) / size))];
      sum[0] += t;
      sum[1] += o;
      sum[2]++;
    }
    return sums.filter(([, , n]) => n >= 3).map(([t, o, n]) => [t / n, o / n]);
  });
  if (blocks.some((side) => side.length < 2)) return null;
  // Each side's means, and the slope over both from what each block is
  // off its side's.
  const means = blocks.map((side) => [
    side.reduce((sum, [t]) => sum + t, 0) / side.length,
    side.reduce((sum, [, o]) => sum + o, 0) / side.length,
  ]);
  let along = 0;
  let together = 0;
  blocks.forEach((side, g) => {
    for (const [t, o] of side) {
      along += (t - means[g][0]) ** 2;
      together += (t - means[g][0]) * (o - means[g][1]);
    }
  });
  if (!along) return null;
  const slope = together / along;
  let strayed = 0;
  blocks.forEach((side, g) => {
    for (const [t, o] of side) {
      strayed += (o - means[g][1] - slope * (t - means[g][0])) ** 2;
    }
  });
  const free = blocks[0].length + blocks[1].length - 3;
  if (free < 6) return null;
  const variance = strayed / free;
  const lever = means[1][0] - means[0][0];
  const error = Math.sqrt(
    variance *
      (1 / blocks[0].length + 1 / blocks[1].length + lever ** 2 / along),
  );
  return { error, free };
}

/**
 * How many of their standard errors a difference must be, with `free`
 * degrees of freedom, to be past chance as `SURE` normal ones are
 * (Student's t, by its expansion in 1 / free, a little under it: by
 * 1.3 % at 6 degrees of freedom, 0.5 % at 8, 0.1 % at 13).
 */
function sureFor(free: number) {
  const z = SURE;
  return (
    z +
    (z ** 3 + z) / (4 * free) +
    (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * free ** 2) +
    (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * free ** 3)
  );
}

/**
 * How many apart a run of 0s and 1s counts as: a line's edge, found or
 * not step by step, is found or lost together over a few pixels on
 * texture, so its steps count as the lag-one correlation leaves apart.
 */
function apartCount(run: number[]) {
  const n = run.length;
  const mean = run.reduce((sum, each) => sum + each, 0) / n;
  let spread = 0;
  let together = 0;
  for (let i = 0; i < n; i++) {
    spread += (run[i] - mean) ** 2;
    if (i) together += (run[i] - mean) * (run[i - 1] - mean);
  }
  const lag = spread ? Math.min(0.9, Math.max(0, together / spread)) : 0;
  return Math.max(1, (n * (1 - lag)) / (1 + lag));
}

/**
 * Whether a side's line is surely one, not texture: found on surely more
 * of its steps (`run`, counted as `apartCount`) than `HOLDS`, which texture
 * makes a straight line on by chance. What a line seen on one side only
 * must be to be said to end.
 */
function surelyHeld(run: number[]) {
  if (!run.length) return false;
  const share = run.reduce((sum, each) => sum + each, 0) / run.length;
  const error = Math.sqrt((share * (1 - share)) / apartCount(run));
  return share - HOLDS > SURE * error;
}

/**
 * Whether a line's edge is found on surely fewer of the steps of `few`
 * than of `many` (each a run of 1 where it is found, 0 where not): its
 * share under `THROUGH` of the other's, and `SURE` standard errors under
 * it (the shares pooled, each run counted as `apartCount`).
 */
function surelyFewer(few: number[], many: number[]) {
  if (!few.length || !many.length) return false;
  const share = (run: number[]) =>
    run.reduce((sum, each) => sum + each, 0) / run.length;
  const [a, b] = [share(few), share(many)];
  if (a >= THROUGH * b) return false;
  const [na, nb] = [apartCount(few), apartCount(many)];
  const pooled = (a * na + b * nb) / (na + nb);
  const error = Math.sqrt(pooled * (1 - pooled) * (1 / na + 1 / nb));
  return b - a >= SURE * error;
}

/**
 * The points that agree on one straight line: those within `STRAY` of
 * the place most of them share, fitted, then those within `STRAY` of that
 * fit, the nearest of each step's (in order of t). Another edge crossing
 * the band, or the line itself on both sides of a step, does not pull it.
 */
function consensus(points: Points): Points {
  // How many are within `STRAY` of each, counted in the offsets sorted;
  // the first with the most.
  const sorted = Float64Array.from(points, ([, o]) => o).sort();
  /** The first of the sorted offsets whose difference from `o` is past `bound` (the same difference the filter takes). */
  const firstPast = (o: number, bound: number, inclusive: boolean) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const d = sorted[mid] - o;
      if (inclusive ? d < bound : d <= bound) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  let best = -1;
  let bestMany = 0;
  for (let i = 0; i < points.length; i++) {
    const o = points[i][1];
    const many = firstPast(o, STRAY, false) - firstPast(o, -STRAY, true);
    if (many > bestMany) {
      bestMany = many;
      best = i;
    }
  }
  const at = best < 0 ? 0 : points[best][1];
  const most =
    best < 0 ? [] : points.filter(([, q]) => Math.abs(q - at) <= STRAY);
  if (most.length < 2) return most;
  const [first] = fitLines([most]);
  // Of a step's points (in order of t), the nearest the fit.
  const held: Points = [];
  for (const point of points) {
    const off = Math.abs(point[1] - first(point[0]));
    if (off > STRAY) continue;
    const last = held[held.length - 1];
    if (last?.[0] !== point[0]) held.push(point);
    else if (off < Math.abs(last[1] - first(last[0]))) {
      held[held.length - 1] = point;
    }
  }
  return held;
}

/**
 * Where `part` breaks a straight line: each line the edges in a ring
 * around the part (a twentieth of the shorter side, at least 16 px) hold,
 * followed across the part. On each side, read as far past the part as
 * it is wide (`sideLength`), the line's edge (facing its way, its
 * direction ±8°) is found step by step within `SHIFT` px across (every
 * top of its strength there, the ones on one straight line kept) and
 * fitted with a straight line; it counts when it holds on 40 % of the
 * ring's reach and a quarter of its steps (`HOLDS`) and keeps within
 * `STRAY` px of the fit. The two sides' fits are met in the part's
 * middle, so a line's slight turn from the Hough's whole degrees costs
 * nothing however wide the part, and a side half the way from one side's
 * middle to the other's carries little of its slope's error across. A
 * side not found near is looked for as far as the ring's reach (a line
 * shifted further). A line is said to be shifted only when its sides are
 * surely apart, and to be gone (it ends, or is missing inside) only when
 * its edge is surely rarer there and every try at it says so (`SURE`);
 * otherwise nothing is said of it: on texture a faint line is read only
 * roughly, and not quite found on every side. Lines seen on one side
 * only are said to end only where the picture goes on past the part on
 * the other; what the part is meant to hide (a pole that stops at a car)
 * is for whoever reads it to judge. A problem when the part is not the
 * picture's size.
 */
export function lineBreaks(
  picture: Pixels,
  part: Mask,
): LineBreak[] | MeasureProblem {
  const problem = sizeProblem(picture, { part });
  if (problem) return problem;
  const around = partReading(picture, part);
  return around ? linesOfPart(around, picture) : [];
}

/** `lineBreaks`, the passes it reads run by `runner`. */
export async function lineBreaksOn(
  picture: Pixels,
  part: Mask,
  runner: Runner,
): Promise<LineBreak[] | MeasureProblem> {
  const problem = sizeProblem(picture, { part });
  if (problem) return problem;
  const around = partReading(picture, part, runner);
  return around ? runPlanOn(linesPlan(around, picture), runner) : [];
}

/** `lineBreaks` of a part's reading, which the other measures of the part share; its sides read from `picture` (the whole, which it is a part of). */
export const linesOfPart = (
  around: PartReading,
  picture: Pixels,
): LineBreak[] => runPlan(linesPlan(around, picture));

/** `linesOfPart` as a plan: the edges round the part and the lines they vote for are batches, following the lines is not. */
export function* linesPlan(
  { reading, part, reach, ringPlan }: PartReading,
  picture: Pixels,
): Plan<LineBreak[]> {
  const { width, height } = reading.picture;
  const { box, whole } = reading;
  const edges = yield* edgesPlan(reading);
  const edgeAt = edgeReader(picture);
  const enough = reach * SIDE;
  const every = Math.max(1, Math.round(reach / SCANNED));
  const inPart = maskBox(part, width, height);
  const long = inPart ? sideLength(inPart, reach) : reach;
  const verdicts: Verdict[] = [];
  /**
   * Follows the line `theta`, `rho` across the part, its breaks added.
   * When both its sides are found and turn from it by more than half a
   * degree (the Hough's whole degrees, or a line a few degrees off a row
   * of lines crossing from one to the next), it is followed again along
   * them once, through the first side: then its sides are looked for
   * round where the line is.
   */
  const study = (theta: number, rho: number, again: boolean) => {
    const r = (theta * Math.PI) / 180;
    const [nx, ny] = [Math.cos(r), Math.sin(r)];
    const [dx, dy] = [-ny, nx];
    const diagonal = Math.hypot(width, height);
    /** The pixel of the picture at t, `offset` across, as [x, y]; null at or past its border pixels. */
    const at = (t: number, offset = 0) => {
      const x = Math.round(rho * nx + t * dx + offset * nx) + box.x;
      const y = Math.round(rho * ny + t * dy + offset * ny) + box.y;
      return x < 1 || y < 1 || x >= whole.width - 1 || y >= whole.height - 1
        ? null
        : [x, y];
    };
    /** The strength at (x, y) of the picture of an edge facing this line's way; 0 when none does. */
    const faces = (x: number, y: number) => edgeAt(x, y, theta);
    /** This line's edge's strength at t, `offset` across; 0 when none faces its way. */
    const facing = (t: number, offset: number) => {
      const xy = at(t, offset);
      return xy ? faces(xy[0], xy[1]) : 0;
    };
    /** This line's edge's strength at t, `offset` across, between the four nearest pixels (bilinear); 0 where none faces its way, NaN where they reach the picture's border pixels (whose strength is read from the border repeated). */
    const strengthAt = (t: number, offset: number) => {
      const fx = rho * nx + t * dx + offset * nx + box.x;
      const fy = rho * ny + t * dy + offset * ny + box.y;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      if (x0 < 1 || y0 < 1 || x0 >= whole.width - 2 || y0 >= whole.height - 2)
        return Number.NaN;
      const ax = fx - x0;
      const ay = fy - y0;
      const s = faces;
      return (
        (1 - ay) * ((1 - ax) * s(x0, y0) + ax * s(x0 + 1, y0)) +
        ay * ((1 - ax) * s(x0, y0 + 1) + ax * s(x0 + 1, y0 + 1))
      );
    };
    /**
     * Where across the line its edge is at t, to a part of a pixel: the
     * top of a Gaussian through its strength at the strongest place a
     * whole pixel from the line and a pixel either side, read along the
     * line's normal (between pixels), so the place does not lean to the
     * pixels' middles as the edge crosses them (the strength-weighted
     * middle of three pixels did, by up to a quarter of a pixel, which a
     * side's slope carried to the part's middle as over a pixel). Their
     * weighted middle when one either side has none; the place when the
     * three make no top; none when one of them reaches the picture's
     * border (the strength there leans, and would pull the fit).
     */
    const placeAcross = (t: number, from: number) => {
      // The pixel nearest is rounded to: the top between them may be a
      // step either way.
      let where = from;
      let a = strengthAt(t, where - 1);
      let b = strengthAt(t, where);
      let c = strengthAt(t, where + 1);
      for (let moved = 0; moved < 2 && (a > b || c > b); moved++) {
        const step = a > c ? -1 : 1;
        where += step;
        [a, b, c] =
          step < 0
            ? [strengthAt(t, where - 1), a, b]
            : [b, c, strengthAt(t, where + 1)];
      }
      if (Number.isNaN(a + b + c)) return null;
      if (b < a || b < c) return where;
      if (!(a > 0 && c > 0)) return where + (c - a) / (a + b + c);
      const [la, lb, lc] = [Math.log(a), Math.log(b), Math.log(c)];
      const curve = la - 2 * lb + lc;
      return curve < 0 ? where + (0.5 * (la - lc)) / curve : where;
    };
    /** Whether this line's edge holds at t `across` from it, as a side's points are held: a top of its strength across (`placeAcross`) within `STRAY` of it. */
    const holdsAt = (t: number, across: number) => {
      const [low, high] = [
        Math.floor(across - STRAY) - 1,
        Math.ceil(across + STRAY) + 1,
      ];
      let below = facing(t, low - 1);
      let here = facing(t, low);
      for (let o = low; o <= high; o++) {
        const above = facing(t, o + 1);
        if (here > below && here >= above) {
          const place = placeAcross(t, o);
          if (place !== null && Math.abs(place - across) <= STRAY) return true;
        }
        [below, here] = [here, above];
      }
      return false;
    };
    /** Where `across` px from the line at t is, 0–1 of the whole picture. */
    const point = (t: number, across: number) => ({
      x: (box.x + rho * nx + t * dx + across * nx) / whole.width,
      y: (box.y + rho * ny + t * dy + across * ny) / whole.height,
    });
    /**
     * A fitted line's turn from this one's, in degrees: going on along t
     * it heads off across by its slope, which turns its normal back.
     */
    const turnOf = (fit: (t: number) => number) =>
      (-Math.atan(fit(1) - fit(0)) * 180) / Math.PI;
    /** A fitted line's direction, 0–179° (179.5 and over is 0). */
    const angleOf = (fit: (t: number) => number) =>
      Math.round((((theta + 90 + turnOf(fit)) % 180) + 180) % 180) % 180;
    /** The line along `fit` (its normal's direction and distance), to follow again. */
    const along = (fit: (t: number) => number, t: number) => {
      const turned = theta + turnOf(fit);
      const q = (turned * Math.PI) / 180;
      const [x, y] = [
        rho * nx + t * dx + fit(t) * nx,
        rho * ny + t * dy + fit(t) * ny,
      ];
      return [turned, x * Math.cos(q) + y * Math.sin(q)] as const;
    };
    // The runs of the line in the part.
    const runs: [number, number][] = [];
    let start: number | null = null;
    for (let t = -diagonal; t <= diagonal; t++) {
      const x = Math.round(rho * nx + t * dx);
      const y = Math.round(rho * ny + t * dy);
      const inside =
        x >= 0 &&
        y >= 0 &&
        x < width &&
        y < height &&
        part[y * width + x] > 127;
      if (inside && start === null) start = t;
      if (!inside && start !== null) {
        runs.push([start, t - 1]);
        start = null;
      }
    }
    for (const [t1, t2] of runs) {
      if (t2 - t1 < 2) continue;
      /**
       * A side: from `from` outward by `step`, at each t every top of the
       * facing edges' strength within `band` px across of `around` (its
       * place to a part of a pixel, `placeAcross`), and of those the ones
       * on one straight line (`consensus`): on texture the line's edge is
       * not always the strongest across, but it is the one that goes on.
       * How many steps its line holds on (`many`, held when `enough` and
       * `HOLDS` of its steps), on how many steps it is all in the picture
       * (`shown`), which of those hold it (`holds`, 1 or 0), and how strong
       * its edge is (on the line). As far as `length`, a side's.
       */
      const side = (
        from: number,
        step: number,
        band: number,
        around: (t: number) => number = () => 0,
        length = long,
      ) => {
        const points: [number, number][] = [];
        const strengths = new Map<[number, number], number>();
        const steps: number[] = [];
        for (let i = BLEND; i <= length; i++) {
          const t = from + step * i;
          if (!at(t)) continue;
          const middle = Math.round(around(t));
          // Shown when all the band is read: an edge past the picture's
          // border pixels may have gone on there.
          if (
            !Number.isNaN(
              strengthAt(t, middle - band - 1) +
                strengthAt(t, middle + band + 1),
            )
          )
            steps.push(t);
          // Tops across the band (of a flat top, its first).
          let below = 0;
          let here = facing(t, middle - band);
          for (let o = middle - band; o <= middle + band; o++) {
            const above = o < middle + band ? facing(t, o + 1) : 0;
            if (here > below && here >= above) {
              const place = placeAcross(t, o);
              if (place !== null) {
                const point: [number, number] = [t, place];
                points.push(point);
                strengths.set(point, here);
              }
            }
            [below, here] = [here, above];
          }
        }
        const held = consensus(points);
        const on = new Set(held.map(([t]) => t));
        return {
          held:
            held.length >= Math.max(enough, HOLDS * steps.length) ? held : null,
          many: held.length,
          shown: steps.length,
          holds: steps.map((t) => (on.has(t) ? 1 : 0)),
          strength: median(held.map((point) => strengths.get(point) ?? 0)),
        };
      };
      /**
       * On about how many of a side's steps along the ring's reach (from
       * `from` by `step`) an edge facing this line's way is within a pixel
       * of each offset from `around`, −`out` − 1 to `out` + 1 (index 0 to
       * 2 `out` + 2): counted on `SCANNED` of them, the rest as those.
       */
      const acrossCounts = (
        from: number,
        step: number,
        out: number,
        around: (t: number) => number = () => 0,
      ) => {
        const many = new Uint16Array(2 * out + 3);
        for (let i = BLEND; i <= reach; i += every) {
          const t = from + step * i;
          if (!at(t)) continue;
          const middle = Math.round(around(t));
          for (let o = -out - 1; o <= out + 1; o++) {
            if (facing(t, middle + o) > 0) {
              many[o + out] += every;
              many[o + out + 1] += every;
              many[o + out + 2] += every;
            }
          }
        }
        return many;
      };
      /**
       * How far across a side's edge may be looked for, of what is within
       * `out` px of the line: rows of bricks, stairs and lane lines
       * repeat, and past half the gap between two of the side's lines
       * (facing this way, each within a pixel of an edge on `enough` of
       * its steps) the next one is as near.
       */
      const room = (from: number, step: number, out: number) => {
        const many = acrossCounts(from, step, out);
        let gap = Number.POSITIVE_INFINITY;
        let last = Number.NEGATIVE_INFINITY;
        for (let o = 1; o < many.length - 1; ) {
          if (many[o] < enough) {
            o++;
            continue;
          }
          let end = o;
          while (end + 1 < many.length - 1 && many[end + 1] >= enough) end++;
          const middle = (o + end) / 2;
          gap = Math.min(gap, middle - last);
          last = middle;
          o = end + 1;
        }
        return Math.floor(gap / 2);
      };
      const close = (from: number, step: number) =>
        Math.min(SHIFT, room(from, step, 2 * SHIFT + 1));
      let before = side(t1, -1, close(t1, -1));
      let after = side(t2, 1, close(t2, 1));
      // A side not found near is looked for round where the other side's
      // line goes on, as far as the ring's reach or half the gap between
      // the other side's lines (where the next of a row is as near, it
      // cannot be told which it is): where most of its steps hold an edge
      // facing its way, then its line read round there. It is the line's
      // only when it is about as strong.
      type Side = ReturnType<typeof side>;
      const like = (one: Side, other: Side) =>
        one.strength <= other.strength * LIKE &&
        other.strength <= one.strength * LIKE;
      const farOff = (
        from: number,
        step: number,
        seen: Side,
        seenFrom: number,
      ) => {
        const [line] = fitLines([seen.held as Points]);
        const out = Math.min(reach, room(seenFrom, -step, reach));
        const many = acrossCounts(from, step, out, line);
        let most = out + 1;
        for (let o = 1; o < many.length - 1; o++) {
          if (many[o] > many[most]) most = o;
        }
        const far = side(
          from,
          step,
          Math.min(SHIFT, out),
          (t) => line(t) + most - out - 1,
        );
        return !far.held || like(far, seen) ? far : null;
      };
      if (before.held && !after.held)
        after = farOff(t2, 1, before, t1) ?? after;
      if (after.held && !before.held)
        before = farOff(t1, -1, after, t2) ?? before;
      if (!before.held && !after.held) continue;
      const fits = fitLines(
        [before.held, after.held].filter((held): held is Points => !!held),
      );
      if (again && Math.abs(turnOf(fits[0])) > 0.5) {
        const [turned, distance] = along(fits[0], before.held ? t1 : t2);
        study(turned, distance, false);
        continue;
      }
      if (!before.held || !after.held) {
        // Seen on one side: it ends, if the picture goes on on the other
        // and the other side's best straight line holds on surely fewer of
        // its steps (else it is only not quite found there).
        const was = !!before.held;
        const [seen, other] = was ? [before, after] : [after, before];
        if (other.shown < enough) continue;
        const [fit] = fits;
        const [from, to] = was ? [t1, t2] : [t2, t1];
        verdicts.push({
          kind:
            surelyHeld(seen.holds) && surelyFewer(other.holds, seen.holds)
              ? 'ends'
              : 'unsure',
          sides: 1,
          angle: angleOf(fit),
          from: point(from, fit(from)),
          to: point(to, fit(to)),
          weight: seen.many,
        });
        continue;
      }
      const [was, is] = fits;
      const angle = angleOf(was);
      const ends = { from: point(t1, was(t1)), to: point(t2, is(t2)) };
      const weight = before.many + after.many;
      const shift = is((t1 + t2) / 2) - was((t1 + t2) / 2);
      if (Math.abs(shift) >= SHIFT_LEAST) {
        // Not surely apart: neither shifted nor surely going on, so
        // nothing is said of it.
        const apart = apartError([before.held, after.held]);
        const sure =
          !!apart && Math.abs(shift) >= sureFor(apart.free) * apart.error;
        verdicts.push({
          kind: sure ? 'shifted' : 'unsure',
          sides: 2,
          angle,
          ...ends,
          ...(sure ? { offset: Math.round(Math.abs(shift) * 10) / 10 } : {}),
          weight,
        });
        continue;
      }
      // Gone inside: its edge found on surely fewer of the steps there
      // than on its sides.
      const inside: number[] = [];
      for (let t = t1; t <= t2; t++) {
        inside.push(holdsAt(t, (was(t) + is(t)) / 2) ? 1 : 0);
      }
      verdicts.push({
        kind: surelyFewer(inside, [...before.holds, ...after.holds])
          ? 'missing'
          : 'goes on',
        sides: 2,
        angle,
        ...ends,
        weight,
      });
    }
  };
  const found = yield* houghPlan(
    edges,
    yield* ringPlan(),
    width,
    height,
    enough * 2,
    reading.cut,
  );
  for (const { theta, rho } of found) study(theta, rho, true);
  // One verdict each line. A line is found from many Hough lines (its
  // edges facing apart, a thin line's two; its halves, when shifted; the
  // directions a degree or two off), and each try meets where its fits
  // are: of those within `SHIFT` (a line's own edges, not the next of a
  // row of lines), the one that read most of the line (its held steps) is
  // its verdict, so a line that ends on one side and is found shifted
  // from both is shifted, and one not surely shifted says nothing.
  const apart = (a: LineBreak['from'], b: LineBreak['from']) =>
    Math.hypot((a.x - b.x) * whole.width, (a.y - b.y) * whole.height);
  const meet = (reach: number) => {
    const near = (a: LineBreak['from'], b: LineBreak['from']) =>
      apart(a, b) <= reach;
    return (a: Verdict | LineBreak, b: Verdict | LineBreak) =>
      turnBetween(a.angle, b.angle) <= 3 &&
      (a.kind === 'ends' ||
      b.kind === 'ends' ||
      ('sides' in a && a.sides === 1) ||
      ('sides' in b && b.sides === 1)
        ? near(a.from, b.from) || near(a.from, b.to) || near(a.to, b.from)
        : (near(a.from, b.from) && near(a.to, b.to)) ||
          (near(a.from, b.to) && near(a.to, b.from)));
  };
  const same = meet(SHIFT);
  const order = verdicts
    .map((_, i) => i)
    .sort((a, b) => verdicts[b].weight - verdicts[a].weight || a - b);
  // That it is gone (missing, or ends) only when every try says so: an
  // edge not found is weaker than one found, and a try that found the
  // line through, or on both sides, leaves it unsure.
  const gone = (kind: Verdict['kind']) => kind === 'missing' || kind === 'ends';
  const judged = new Set<number>();
  const kept: number[] = [];
  for (const i of order) {
    if (judged.has(i)) continue;
    const tries = order.filter((j) => same(verdicts[i], verdicts[j]));
    for (const j of tries) judged.add(j);
    if (gone(verdicts[i].kind) && !tries.every((j) => gone(verdicts[j].kind)))
      continue;
    kept.push(i);
  }
  const rounded = ({ x, y }: LineBreak['from']) => ({
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
  });
  const breaks: LineBreak[] = kept
    .sort((a, b) => a - b)
    .map((i) => verdicts[i])
    .flatMap(({ kind, sides, weight, from, to, ...rest }) =>
      kind === 'unsure' || kind === 'goes on'
        ? []
        : [{ kind, ...rest, from: rounded(from), to: rounded(to) }],
    );
  // One break each line: a line wider than `SHIFT` is judged at each of
  // its edges; a line that ends seen from one side and breaks otherwise
  // seen from both is that.
  const close = meet(2 * SHIFT);
  return breaks.filter(
    (one, i) =>
      !breaks.some(
        (other, j) =>
          j !== i &&
          close(one, other) &&
          (one.kind === 'ends'
            ? other.kind !== 'ends' || j < i
            : other.kind !== 'ends' && j < i),
      ),
  );
}
