// Whether the straight lines around a part of a picture go on through it:
// a rail, a curb, a lane line, a wall's edge. One that comes out of the
// part shifted, goes into it and never comes out, or comes out but is gone
// inside, is what a viewer's eye catches first. Found from the edges just
// around the part (a Hough transform), then on each side the edge itself,
// read from the picture as far past the part as the line is in it, told
// from the texture beside it, fitted with a straight line and the two met
// in the part's middle. Pure; what it takes is in scales.ts.

import type { Pixels } from '@photo/engine';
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
  task,
} from './runner';
import {
  type Box,
  blurPlan,
  growPlan,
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
 * Where a side's held points cross from one edge to the next: a row's, a
 * twin's a few pixels over, when the line they were read along heads a
 * little off theirs. Its near half and far half (along it) fitted with
 * one slope (the edges' own) are surely apart, as a shift's sides are
 * (`apartOf`), and by `SHIFT_LEAST` or more. The near half's fit, to
 * follow the edge nearest the part along; null when they are one line.
 */
function crossing(held: Points): ((t: number) => number) | null {
  const half = held.length >> 1;
  const [near, far] = [held.slice(0, half), held.slice(half)];
  const apart = apartOf([near, far]);
  if (
    !apart ||
    Math.abs(apart.gap) < SHIFT_LEAST ||
    Math.abs(apart.gap) < sureFor(apart.free) * apart.error
  )
    return null;
  return fitLines([near, far])[0];
}

/**
 * How many standard errors (normal) a break is past chance, to be said:
 * once in a thousand either way. A shift, its sides this many of its
 * errors apart (`apartOf`, as Student's t with its degrees of freedom:
 * `sureFor`), so a line on texture is not said to be shifted by where the
 * texture puts its edge; and `SHIFT_LEAST` apart or more, which on clean
 * lines is what holds: there the blocks' error is a tenth of a pixel or
 * less and what is left of the pixels' ripple in a side's place is about
 * as much, so the error alone is not the bar it is on texture; an end or
 * a line missing inside, its edge found on this many fewer of the steps
 * where it is gone (`surelyFewer`, one way), so a faint line not quite
 * found is not said to be gone. One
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
 * How many windows, each as wide as a side's band, a side's line is read
 * against either side of it (`textureOf`): its texture's own chance lines
 * there, so a line is told from texture by what the picture's texture
 * does beside it (streaks hold a straight line as often as a faint line
 * does). Enough that the next lines (a twin, a row's next two) leave most
 * of them texture, and some ten are left to read its spread.
 */
const WINDOWS = 8;
/** The fewest windows of texture a side's line is judged against (`standing`), so their spread has six degrees of freedom or more: near the picture's border, or a part across most of it, fewer are read and nothing is said. */
const LEAST_WINDOWS = 7;
/** `SURE` with its tail shared by the three lengths a side is judged at (`lineOf`): 0.05 % one way, a third of it each. */
const SURE_OF_THREE = 3.59;
/** A side is read from this many pixels past the part: nearer, the part's edge (a fill blending in, the step itself) is still in the 3 × 3 mean and the Sobel. */
const BLEND = 3;
/** How many of the ring's reaches along a line where it leaves the ring is looked for (`outOfRing`): a line crossing the part's edge at 20° or more is out by then; one nearer along it stays in the ring further and is read no further. */
const ALONG_RING = 3;
/**
 * A side read straight whose line holds on fewer than this share of the
 * steps it is shown on, and bends (`STRAY` off its chord over the side),
 * is read again along the curve through what it held (`follow`), as many
 * as `FOLLOWS` times while that holds more of it: a line bending (a lens's
 * barrel, a road) leaves a straight band where its bend takes it more
 * than a pixel or so off, the sooner the longer the side, so sides as
 * long as a large part is across. A bend is also why a side that bends
 * and a shift said of a bend need this share (`sure`).
 */
const FOLLOWED = 0.75;
const FOLLOWS = 3;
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

/** What a try at a line found: a break, or that it goes on, or not surely either; on one side or both; how many steps of it held; which way the edge it read faces (0–360°); and, seen on both, each side's own direction and facing (a bending line's differ from its middle's). */
type Verdict = Omit<LineBreak, 'kind'> & {
  kind: LineBreak['kind'] | 'goes on' | 'unsure';
  sides: 1 | 2;
  weight: number;
  facing: number;
  sideWays?: [Way, Way];
};

/** A direction (0–179°) and the way its edge faces (0–360°). */
type Way = { angle: number; facing: number };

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

/** How near an edge's way must be to a line's (`TURN`), as the cosine of the turn between them. */
const FACING = Math.cos((TURN * Math.PI) / 180);

/** The side of the tiles `edgeReader` works out a picture's edges in. */
const TILE = 32;

/**
 * Each pixel's edge as `edgeRows` makes it (on the 3 × 3 mean of the seen
 * pixels' lightness, the picture's border held), worked out in tiles of
 * `TILE` px where they are first asked for: a line's sides are read far
 * past the part, but only along it. The strength, 0 under `EDGE`, and the
 * way it faces (a unit vector), at (x, y) of `picture`.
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
    const edges = new Float32Array(TILE * TILE * 3);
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
        const length = Math.sqrt(size);
        const at = (j * TILE + i) * 3;
        edges[at] = length / 8;
        edges[at + 1] = gx / length;
        edges[at + 2] = gy / length;
      }
    }
    return edges;
  };
  const across = Math.ceil(width / TILE);
  let last = -1;
  let edges: Float32Array = new Float32Array(0);
  /** The strength at (x, y), a pixel inside the picture, of an edge facing the way (`wx`, `wy`, a unit vector) ±`TURN`; 0 when none does. */
  return (x: number, y: number, wx: number, wy: number) => {
    const [tx, ty] = [Math.floor(x / TILE), Math.floor(y / TILE)];
    const key = ty * across + tx;
    if (key !== last) {
      tiles[key] ??= work(tx, ty);
      edges = tiles[key];
      last = key;
    }
    const at = ((y - ty * TILE) * TILE + x - tx * TILE) * 3;
    return edges[at] >= EDGE &&
      edges[at + 1] * wx + edges[at + 2] * wy >= FACING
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
 * How many blocks a side's steps are cut into for its error (`blocksOf`):
 * a side's place wanders together over a few pixels on texture, and each
 * block's mean place is about apart from the next's.
 */
const BLOCKS = 8;

/**
 * A side's points cut into `BLOCKS` along it, each block's mean place
 * (three or more points): what each fit and its error here is read from.
 */
function blocksOf(points: Points): [number, number][] {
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
  return sums
    .filter(([, , n]) => n >= 3)
    .map(([t, o, n]) => [t / n, o / n] as [number, number]);
}

/**
 * Lines through groups of blocks (`blocksOf`), one slope for all, each
 * group its own place, by least squares: the slope, each group's mean
 * (along, across), how far along they spread (the sum of squares), and
 * what the blocks stray from their lines, as a variance with its degrees
 * of freedom: grown by how much each block's stray goes on into the next
 * (their lag-one correlation, at least none: a side's place wanders
 * together over a few blocks on texture, and the blocks count as fewer
 * apart). Null with fewer than two blocks a group, or six degrees of
 * freedom (`sureFor` is not exact under them).
 */
function blockLines(groups: [number, number][][]) {
  if (groups.some((side) => side.length < 2)) return null;
  const means = groups.map((side) => [
    side.reduce((sum, [t]) => sum + t, 0) / side.length,
    side.reduce((sum, [, o]) => sum + o, 0) / side.length,
  ]);
  let along = 0;
  let together = 0;
  groups.forEach((side, g) => {
    for (const [t, o] of side) {
      along += (t - means[g][0]) ** 2;
      together += (t - means[g][0]) * (o - means[g][1]);
    }
  });
  if (!along) return null;
  const slope = together / along;
  let strayed = 0;
  let onward = 0;
  groups.forEach((side, g) => {
    const off = side.map(
      ([t, o]) => o - means[g][1] - slope * (t - means[g][0]),
    );
    off.forEach((each, k) => {
      strayed += each ** 2;
      if (k) onward += each * off[k - 1];
    });
  });
  const free =
    groups.reduce((sum, side) => sum + side.length, 0) - groups.length - 1;
  if (free < 6) return null;
  const lag = strayed ? Math.min(0.9, Math.max(0, onward / strayed)) : 0;
  const variance = ((strayed / free) * (1 + lag)) / (1 - lag);
  return { slope, means, along, variance, free };
}

/**
 * How far apart two sides' lines (one slope) are, with its standard error
 * and degrees of freedom: from their blocks' lines (`blockLines`), so how
 * a side's edge wanders on texture, and the slope it reads from it, shows,
 * and carries across the part (the lever between the sides). One reading
 * for the distance and its error, so the one is judged by the other. Null
 * as `blockLines` is.
 */
function apartOf(
  groups: [Points, Points],
): { gap: number; error: number; free: number } | null {
  const blocks = groups.map(blocksOf);
  const fit = blockLines(blocks);
  if (!fit) return null;
  const { slope, means, along, variance, free } = fit;
  const lever = means[1][0] - means[0][0];
  return {
    gap: means[1][1] - means[0][1] - slope * lever,
    error: Math.sqrt(
      variance *
        (1 / blocks[0].length + 1 / blocks[1].length + lever ** 2 / along),
    ),
    free,
  };
}

/**
 * How far apart two sides of a line bending gently are (a lens's
 * barrel, a road's curve): one curve through both sides' blocks
 * (`blocksOf`), its place, slope and bend shared and the far side's place
 * its own, by least squares; the step between them at `middle` (the
 * part's), its standard error and degrees of freedom (the blocks' strays
 * grown by their lag-one correlation, as `blockLines`'s), and the curve
 * between the sides (the step's half added, where the line went on in
 * the part), each side's (`side`) and its tangent at `middle`. Symmetric
 * sides read the step apart from the bend, so a bend costs little. Null
 * with fewer than two blocks a side, or six degrees of freedom.
 */
function bentApartOf(groups: [Points, Points], middle: number) {
  const blocks = groups.map(blocksOf);
  if (blocks.some((side) => side.length < 2)) return null;
  const free = blocks[0].length + blocks[1].length - 4;
  if (free < 6) return null;
  // Along in units of the sides' reach from the middle, so the bend's
  // squares stay near 1.
  const reach = Math.max(
    ...blocks.flat().map(([t]) => Math.abs(t - middle)),
    1,
  );
  const rows = blocks.flatMap((side, g) =>
    side.map(([t, o]) => {
      const u = (t - middle) / reach;
      return { x: [1, u, u * u, g], o };
    }),
  );
  const normal = Array.from({ length: 4 }, () => new Float64Array(5));
  for (const { x, o } of rows) {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) normal[i][j] += x[i] * x[j];
      normal[i][4] += x[i] * o;
    }
  }
  const inverse = invert(normal.map((row) => Array.from(row.slice(0, 4))));
  if (!inverse) return null;
  const fit = inverse.map((row) =>
    row.reduce((sum, each, j) => sum + each * normal[j][4], 0),
  );
  let strayed = 0;
  let onward = 0;
  let last = Number.NaN;
  rows.forEach(({ x, o }, k) => {
    const off = o - x.reduce((sum, each, i) => sum + each * fit[i], 0);
    strayed += off ** 2;
    // The lag runs within a side, not across the part.
    if (k && rows[k - 1].x[3] === x[3]) onward += off * last;
    last = off;
  });
  const lag = strayed ? Math.min(0.9, Math.max(0, onward / strayed)) : 0;
  const variance = ((strayed / free) * (1 + lag)) / (1 - lag);
  const [a, b, c, gap] = fit;
  return {
    gap,
    side: (t: number, after: boolean) => {
      const u = (t - middle) / reach;
      return a + b * u + c * u * u + (after ? gap : 0);
    },
    tangent: (t: number) => a + gap / 2 + (b * (t - middle)) / reach,
    error: Math.sqrt(variance * inverse[3][3]),
    free,
    curve: (t: number) => {
      const u = (t - middle) / reach;
      return a + b * u + c * u * u + gap / 2;
    },
  };
}

/**
 * One gently bending curve through a side's points: its place, slope and
 * bend by least squares (along in units of the points' half-span from
 * their middle, so the bend's squares stay near 1), to read the side
 * again along. Null with fewer than three points or none to fit.
 */
function curveThrough(points: Points): ((t: number) => number) | null {
  if (points.length < 3) return null;
  let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const [t] of points) [low, high] = [Math.min(low, t), Math.max(high, t)];
  const [middle, half] = [(low + high) / 2, Math.max((high - low) / 2, 1)];
  const normal = Array.from({ length: 3 }, () => new Float64Array(4));
  for (const [t, place] of points) {
    const u = (t - middle) / half;
    const x = [1, u, u * u];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) normal[i][j] += x[i] * x[j];
      normal[i][3] += x[i] * place;
    }
  }
  const inverse = invert(normal.map((row) => Array.from(row.slice(0, 3))));
  if (!inverse) return null;
  const [a, b, c] = inverse.map((row) =>
    row.reduce((sum, each, j) => sum + each * normal[j][3], 0),
  );
  return (t: number) => {
    const u = (t - middle) / half;
    return a + b * u + c * u * u;
  };
}

/** The inverse of a small square matrix (Gauss–Jordan, the largest pivot), or null when it has none. */
function invert(matrix: number[][]): number[][] | null {
  const n = matrix.length;
  const rows = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    }
    if (Math.abs(rows[pivot][col]) < 1e-12) return null;
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    const lead = rows[col][col];
    for (let j = 0; j < 2 * n; j++) rows[col][j] /= lead;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const by = rows[r][col];
      if (by) for (let j = 0; j < 2 * n; j++) rows[r][j] -= by * rows[col][j];
    }
  }
  return rows.map((row) => row.slice(n));
}

/**
 * Whether two sides' lines surely head apart, by enough to move the line
 * `SHIFT_LEAST` px or more across `across` (the part): each side's slope
 * from its blocks (`blocksOf`) by least squares, their difference past
 * chance by the strays from both sides' lines (pooled, grown by their
 * lag-one correlation as `blockLines`'s). A line bending gently, or two
 * lines meeting at an angle, is not one straight line to meet in the
 * middle.
 */
function headApart(groups: [Points, Points], across: number) {
  const sides = groups.map((points) => {
    const blocks = blocksOf(points);
    const n = blocks.length;
    const t = blocks.reduce((sum, [each]) => sum + each, 0) / n;
    const o = blocks.reduce((sum, [, each]) => sum + each, 0) / n;
    let along = 0;
    let together = 0;
    for (const [bt, bo] of blocks) {
      along += (bt - t) ** 2;
      together += (bt - t) * (bo - o);
    }
    const slope = along ? together / along : 0;
    const off = blocks.map(([bt, bo]) => bo - o - slope * (bt - t));
    return { n, along, slope, off };
  });
  const free = sides[0].n + sides[1].n - 4;
  if (free < 6 || !sides[0].along || !sides[1].along) return false;
  let strayed = 0;
  let onward = 0;
  for (const { off } of sides) {
    off.forEach((each, k) => {
      strayed += each ** 2;
      if (k) onward += each * off[k - 1];
    });
  }
  const lag = strayed ? Math.min(0.9, Math.max(0, onward / strayed)) : 0;
  const variance = ((strayed / free) * (1 + lag)) / (1 - lag);
  const turn = Math.abs(sides[0].slope - sides[1].slope);
  return (
    (turn * across) / 2 >= SHIFT_LEAST &&
    turn >=
      sureFor(free) *
        Math.sqrt(variance * (1 / sides[0].along + 1 / sides[1].along))
  );
}

/**
 * How many of their standard errors a difference must be, with `free`
 * degrees of freedom, to be past chance as `z` normal ones are (Student's
 * t, by its expansion in 1 / free, a little under it: by 1.3 % at 6
 * degrees of freedom, 0.5 % at 8, 0.1 % at 13).
 */
function sureFor(free: number, z = SURE) {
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

/** A side's line against its texture (`textureOf`): the share of its steps it holds on, of how many (`steps`), and the shares the texture's best lines hold in the windows beside it (`others`, NaN where too little of a window is read). */
type Stand = { share: number; steps: number; others: number[] };

/** A share's least deviation over `steps`: what as many independent steps give, binomially (at its rate, a half step either way). */
const binomial = (rate: number, steps: number) => {
  const p = (rate * steps + 0.5) / (steps + 1);
  return Math.sqrt((p * (1 - p)) / steps);
};

/**
 * Which of a side's windows hold lines of their own, a twin or a row's
 * (all of the side read): on `THROUGH` of their steps or more, and more
 * than `SURE` of the windows' spread (the median of how far they are from
 * their median, at least `binomial`) over their median. Texture's chance
 * lines hold a little way each, so over all of the side they hold on few
 * of its steps.
 */
function linesAmong({ steps, others }: Stand): boolean[] {
  const read = others.filter((each) => !Number.isNaN(each));
  const middle = median(read.slice());
  const off = median(read.map((each) => Math.abs(each - middle)));
  const most = middle + SURE * Math.max(1.4826 * off, binomial(middle, steps));
  return others.map((each) => each >= THROUGH && each > most);
}

/**
 * How a side's line stands against its texture's windows, but those that
 * hold lines of their own (`lines`, `linesAmong`): their mean and
 * deviation (at least `binomial`), with the tail texture has (a field's
 * edge straight for a while in one window of many). How many deviations
 * the line is over them (`z`, as a new one of them would be: their
 * mean's error in), past chance when `SURE_OF_THREE` of them (as
 * Student's t with their degrees of freedom): `stands`, and by how much
 * (`by`, z over what it must be); the deviation (`spread`). Null with
 * fewer than `LEAST_WINDOWS` of texture: where lines are all there is
 * beside it (a row of them as far as is read: stairs, blinds), a line is
 * not told from the texture's, nor a long streak from a line.
 */
function standing({ share, steps, others }: Stand, lines: boolean[]) {
  if (!steps) return null;
  const texture = others.filter((each, k) => !Number.isNaN(each) && !lines[k]);
  const n = texture.length;
  if (n < LEAST_WINDOWS) return null;
  const mean = texture.reduce((sum, each) => sum + each, 0) / n;
  const deviation = Math.max(
    Math.sqrt(
      texture.reduce((sum, each) => sum + (each - mean) ** 2, 0) / (n - 1),
    ),
    binomial(mean, steps),
  );
  const spread = deviation * Math.sqrt(1 + 1 / n);
  const z = (share - mean) / spread;
  const sure = sureFor(n - 1, SURE_OF_THREE);
  return { stands: z >= sure, by: z / sure, spread };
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

/** A group of tries at lines through a part (`studyTries`): what is round the part of the picture (`region`, from `regionX`, `regionY` of it), the part's crop and its masks, and the tries (`theta`, `rho` pairs, in the crop). What is read of the picture is within `around` (in the picture's pixels), its border as the picture's. */
type StudyJob = {
  region: Uint8ClampedArray;
  regionX: number;
  regionY: number;
  regionWidth: number;
  regionHeight: number;
  wholeWidth: number;
  wholeHeight: number;
  part: Mask;
  ring: Mask;
  nearPart: Mask;
  width: number;
  height: number;
  box: { x: number; y: number };
  reach: number;
  inside: Box;
  around: { x0: number; y0: number; x1: number; y1: number };
  tries: number[];
};

/**
 * Each try of a group followed across the part (its verdicts, a second
 * try along its fit within it): the picture's edges read where it goes,
 * in 32 px pieces, once for the group.
 */
function studyTries(job: StudyJob): Verdict[][] {
  const { part, ring, nearPart, width, height, box, reach } = job;
  const whole = { width: job.wholeWidth, height: job.wholeHeight };
  const { x0, y0, x1, y1 } = job.around;
  // The region's edges are the picture's where read: `around` is three
  // pixels inside it but at the picture's border (the 3 × 3 mean and the
  // Sobel reach two).
  const regionEdgeAt = edgeReader({
    width: job.regionWidth,
    height: job.regionHeight,
    data: job.region,
  });
  const edgeAt = (x: number, y: number, wx: number, wy: number) =>
    regionEdgeAt(x - job.regionX, y - job.regionY, wx, wy);
  const enough = reach * SIDE;
  const every = Math.max(1, Math.round(reach / SCANNED));
  let verdicts: Verdict[] = [];
  /**
   * Follows the line `theta`, `rho` across the part, its breaks added.
   * When both its sides are found and turn from it by more than half a
   * degree (the Hough's whole degrees, or a line a few degrees off a row
   * of lines crossing from one to the next), it is followed again along
   * them once, through the first side: then its sides are looked for
   * round where the line is.
   */
  /** The lines this group studied: each one's direction (0–360°) and how far across the part's middle it passes. */
  const studied: [number, number][] = [];
  const { inside } = job;
  const [mx, my] = [inside.x + inside.width / 2, inside.y + inside.height / 2];
  const offOf = (theta: number, rho: number) => {
    const r = (theta * Math.PI) / 180;
    return mx * Math.cos(r) + my * Math.sin(r) - rho;
  };
  /**
   * A try followed again along its fit, unless the group already followed
   * that line (within half a degree, facing the same way, and `STRAY` px
   * across the part's middle): a direction a degree off a line's comes to
   * the line's own.
   */
  const restudy = (theta: number, rho: number) => {
    const off = offOf(theta, rho);
    if (
      studied.some(
        ([angle, across]) =>
          turnBetween(angle, theta, 360) <= 0.5 &&
          Math.abs(across - off) <= STRAY,
      )
    )
      return;
    study(theta, rho, false);
  };
  const study = (theta: number, rho: number, again: boolean) => {
    studied.push([theta, offOf(theta, rho)]);
    const r = (theta * Math.PI) / 180;
    const [nx, ny] = [Math.cos(r), Math.sin(r)];
    const [dx, dy] = [-ny, nx];
    const diagonal = Math.hypot(width, height);
    /** The pixel of the picture at t, `offset` across, as [x, y]; null at or past its border pixels. */
    const at = (t: number, offset = 0) => {
      const x = Math.round(rho * nx + t * dx + offset * nx) + box.x;
      const y = Math.round(rho * ny + t * dy + offset * ny) + box.y;
      return x < Math.max(1, x0) ||
        y < Math.max(1, y0) ||
        x >= Math.min(whole.width, x1) - 1 ||
        y >= Math.min(whole.height, y1) - 1
        ? null
        : [x, y];
    };
    /** The strength at (x, y) of the picture of an edge facing this line's way; 0 when none does. */
    const faces = (x: number, y: number) => edgeAt(x, y, nx, ny);
    /** This line's edge's strength at t, `offset` across; 0 when none faces its way. */
    const facing = (t: number, offset: number) => {
      const xy = at(t, offset);
      return xy ? faces(xy[0], xy[1]) : 0;
    };
    /** This line's edge's strength at t, `offset` across, between the four nearest pixels (bilinear); 0 where none faces its way, NaN where they reach the picture's border pixels (whose strength is read from the border repeated). */
    const strengthAt = (t: number, offset: number) => {
      const fx = rho * nx + t * dx + offset * nx + box.x;
      const fy = rho * ny + t * dy + offset * ny + box.y;
      const px = Math.floor(fx);
      const py = Math.floor(fy);
      if (
        px < Math.max(1, x0) ||
        py < Math.max(1, y0) ||
        px >= Math.min(whole.width, x1) - 2 ||
        py >= Math.min(whole.height, y1) - 2
      )
        return Number.NaN;
      const ax = fx - px;
      const ay = fy - py;
      const s = faces;
      return (
        (1 - ay) * ((1 - ax) * s(px, py) + ax * s(px + 1, py)) +
        ay * ((1 - ax) * s(px, py + 1) + ax * s(px + 1, py + 1))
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
    /** Whether the pixel at t, `offset` across, is in `mask` (of the crop). */
    const within = (mask: Mask, t: number, offset: number) => {
      const xy = at(t, offset);
      if (!xy) return false;
      const [x, y] = [xy[0] - box.x, xy[1] - box.y];
      return (
        x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] > 127
      );
    };
    /** How far from `from` by `step` the line is last in the ring (where it leaves it), as far as `ALONG_RING` reaches. */
    const outOfRing = (from: number, step: number) => {
      let last = 0;
      for (let i = 1; i <= ALONG_RING * reach; i++) {
        if (within(ring, from + step * i, 0)) last = i;
      }
      return last;
    };
    /**
     * A side's line against its texture, read along `fit` from `from` by
     * `step` (every `every` steps), as far as each of `lengths`: every top
     * of the facing edges' strength in the line's window (within `band`
     * px of `fit`) and `WINDOWS` windows as wide either side of it, and in
     * each window its best line parallel to `fit`, on how many of the
     * steps it is read on (all of it in the picture, clear of the part
     * and the pixels blending into it) a top is within a pixel of the
     * place most share; its share of them. Picked as a side's line is,
     * the best place of a band, so texture's chance lines stand as high
     * in each window as in the line's. Only the steps past the ring are
     * read: the line was picked there (the Hough's strongest), as the
     * windows were not.
     */
    const textureOf = (
      from: number,
      step: number,
      fit: (t: number) => number,
      band: number,
      lengths: number[],
    ): Stand[] => {
      const span = 2 * band + 1;
      const count = 2 * WINDOWS + 1;
      const out = band + WINDOWS * span;
      const longest = Math.max(...lengths);
      // For each window, the steps it is read on, and its tops: each
      // step's, and where across the window (0 to `span` − 1).
      const read = Array.from(
        { length: count },
        () => new Uint8Array(longest + 1),
      );
      const tops = Array.from({ length: count }, (): number[] => []);
      for (let i = BLEND; i <= longest; i += every) {
        const t = from + step * i;
        if (!at(t) || within(ring, t, fit(t)) || within(nearPart, t, fit(t)))
          continue;
        const middle = Math.round(fit(t));
        for (let k = 0; k < count; k++) {
          const centre = middle + (k - WINDOWS) * span;
          // The line's own window where its place is in the picture
          // (a pixel either way, and the Sobel's): a line along the
          // border is read as far as it is there. Cut short, its window
          // holds fewer chance lines, so it only stands out less.
          const reach = k === WINDOWS ? 2 : band + 1;
          if (
            Number.isNaN(
              strengthAt(t, centre - reach) + strengthAt(t, centre + reach),
            ) ||
            within(nearPart, t, centre - band) ||
            within(nearPart, t, centre) ||
            within(nearPart, t, centre + band)
          )
            continue;
          read[k][i] = 1;
        }
        let below = facing(t, middle - out - 1);
        let here = facing(t, middle - out);
        for (let o = -out; o <= out; o++) {
          const above = facing(t, middle + o + 1);
          if (here > below && here >= above) {
            const k = Math.round(o / span) + WINDOWS;
            if (read[k][i]) tops[k].push(i, o - (k - WINDOWS) * span + band);
          }
          [below, here] = [here, above];
        }
      }
      return lengths.map((length) => {
        /** The steps window `k` is read on, as far as `length`. */
        const stepsOf = (k: number) => {
          let n = 0;
          for (let i = BLEND; i <= length; i++) n += read[k][i];
          return n;
        };
        /**
         * On how many of them a top is within a pixel of the place most
         * share, along the line tilted as far as a side's fit may tilt
         * from where its points were first taken (`consensus`: within
         * `STRAY` of one place, so `2 STRAY` across its length): each
         * window's best, as the line's is.
         */
        const best = (k: number) => {
          let most = 0;
          const list = tops[k];
          for (let tilt = -2 * STRAY; tilt <= 2 * STRAY; tilt++) {
            const hits = new Uint16Array(span);
            for (let j = 0; j < list.length && list[j] <= length; ) {
              const i = list[j];
              const by = Math.round((tilt * (i - BLEND)) / (length - BLEND));
              let near = 0;
              for (; j < list.length && list[j] === i; j += 2) {
                const p = list[j + 1] - by;
                for (let q = Math.max(0, p - 1); q <= p + 1 && q < span; q++) {
                  near |= 1 << q;
                }
              }
              for (let p = 0; p < span; p++) if (near & (1 << p)) hits[p]++;
            }
            for (const each of hits) most = Math.max(most, each);
          }
          return most;
        };
        const steps = stepsOf(WINDOWS);
        const others: number[] = [];
        for (let k = 0; k < count; k++) {
          if (k === WINDOWS) continue;
          const n = stepsOf(k);
          others.push(
            n && n >= Math.max(enough / every, steps / 2)
              ? best(k) / n
              : Number.NaN,
          );
        }
        return { share: steps ? best(WINDOWS) / steps : 0, steps, others };
      });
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
    /** The way a fitted line's edge faces, 0–360°. */
    const facingOf = (fit: (t: number) => number) =>
      (((theta + turnOf(fit)) % 360) + 360) % 360;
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
    each: for (const [t1, t2] of runs) {
      if (t2 - t1 < 2) continue;
      // Its sides are read as far past the part as the line is in it, so
      // each is about half the way from one side's middle to the other's
      // and the slope it reads carries little across; and at least the
      // ring's reach past where it leaves the ring (`outOfRing`), as only
      // the steps past the ring tell a line from texture (`lineOf`): a
      // part thinner than the ring (a wire, a scratch) is judged too. A
      // line seen only a little way past the part is judged on the steps
      // where it is.
      const longOf = (from: number, step: number) =>
        Math.max(t2 - t1, outOfRing(from, step) + reach);
      /**
       * A side: from `from` outward by `step`, at each t every top of the
       * facing edges' strength within `band` px across of `around` (its
       * place to a part of a pixel, `placeAcross`), and of those the ones
       * on one straight line (`consensus`): on texture the line's edge is
       * not always the strongest across, but it is the one that goes on.
       * How many steps its line holds on (`many`, held when `enough`), on
       * how many steps it is all in the picture (`shown`), which of those
       * hold it (`holds`, 1 or 0), how strong its edge is (on the line),
       * and the `band` and `length` it was read with. As far as `length`,
       * a side's. Whether its line is one, not texture, is `lineOf`.
       */
      const side = (
        from: number,
        step: number,
        band: number,
        around: (t: number) => number = () => 0,
        length = longOf(from, step),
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
        // Agreeing on one line as they lie about what they were read
        // along (a fit, a bend), so a bending line's side is held as far
        // as it goes.
        const read = new Map<[number, number], [number, number]>();
        const held = consensus(
          points.map((point) => {
            const off: [number, number] = [
              point[0],
              point[1] - around(point[0]),
            ];
            read.set(off, point);
            return off;
          }),
        ).map((off) => read.get(off) as [number, number]);
        const on = new Set(held.map(([t]) => t));
        return {
          held: held.length >= enough ? held : null,
          many: held.length,
          shown: steps.length,
          around,
          holds: steps.map((t) => (on.has(t) ? 1 : 0)),
          strength: median(held.map((point) => strengths.get(point) ?? 0)),
          band,
          length,
        };
      };
      /**
       * On about how many of a side's steps along the ring's reach (from
       * `from` by `step`) an edge facing this line's way (with `tops`, a
       * top of its strength across) is within a pixel of each offset from
       * `around`, −`out` − 1 to `out` + 1 (index 0 to 2 `out` + 2): counted
       * on `SCANNED` of them, the rest as those.
       */
      const acrossCounts = (
        from: number,
        step: number,
        out: number,
        around: (t: number) => number = () => 0,
        tops = false,
      ) => {
        const many = new Uint16Array(2 * out + 3);
        for (let i = BLEND; i <= reach; i += every) {
          const t = from + step * i;
          if (!at(t)) continue;
          const middle = Math.round(around(t));
          for (let o = -out - 1; o <= out + 1; o++) {
            const here = facing(t, middle + o);
            if (
              here > 0 &&
              (!tops ||
                (here > facing(t, middle + o - 1) &&
                  here >= facing(t, middle + o + 1)))
            ) {
              many[o + out] += every;
              many[o + out + 1] += every;
              many[o + out + 2] += every;
            }
          }
        }
        return many;
      };
      /**
       * A side's lines within `out` px of `around` (the line), facing this
       * way, each within a pixel of an edge (with `tops`, of a top of its
       * strength, so two lines a few pixels apart are two) on `enough` of
       * its steps: how far across each is, px from `around`, in order.
       */
      const linesAcross = (
        from: number,
        step: number,
        out: number,
        around?: (t: number) => number,
        tops = false,
      ) => {
        const many = acrossCounts(from, step, out, around, tops);
        const middles: number[] = [];
        for (let o = 1; o < many.length - 1; ) {
          if (many[o] < enough) {
            o++;
            continue;
          }
          let end = o;
          while (end + 1 < many.length - 1 && many[end + 1] >= enough) end++;
          middles.push((o + end) / 2 - out - 1);
          o = end + 1;
        }
        return middles;
      };
      /**
       * How far across a side's edge may be looked for, of what is within
       * `out` px of `around`: rows of bricks, stairs and lane lines repeat,
       * and past half the gap between two of the side's lines
       * (`linesAcross`) the next one is as near.
       */
      const room = (
        from: number,
        step: number,
        out: number,
        around?: (t: number) => number,
      ) => {
        const middles = linesAcross(from, step, out, around);
        let gap = Number.POSITIVE_INFINITY;
        for (let i = 1; i < middles.length; i++) {
          gap = Math.min(gap, middles[i] - middles[i - 1]);
        }
        return gap / 2;
      };
      const close = (from: number, step: number) =>
        Math.min(SHIFT, Math.floor(room(from, step, 2 * SHIFT + 1)));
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
      /** Where a side's line is along it: what it was read along, and the straight line its points keep to off that. */
      const curveOf = (one: Side) => {
        const [line] = fitLines([
          (one.held as Points).map(([t, place]): [number, number] => [
            t,
            place - one.around(t),
          ]),
        ]);
        return (t: number) => one.around(t) + line(t);
      };
      /**
       * A side read again along the curve through what it held, while its
       * line holds on fewer than `FOLLOWED` of the steps it is shown on,
       * the curve bends off its chord by `STRAY` or more over the side (a
       * bend, not texture, kept it short), and that holds more of it.
       */
      const follow = (one: Side, from: number, step: number) => {
        let best = one;
        for (let k = 0; k < FOLLOWS && best.held; k++) {
          if (best.many >= FOLLOWED * best.shown) break;
          const curve = curveThrough(best.held);
          if (!curve) break;
          const far = from + step * best.length;
          const sag = curve((from + far) / 2) - (curve(from) + curve(far)) / 2;
          if (Math.abs(sag) < STRAY) break;
          const again = side(from, step, best.band, curve, best.length);
          if (!again.held || again.many <= best.many) break;
          best = again;
        }
        return best;
      };
      const farOff = (
        from: number,
        step: number,
        seen: Side,
        seenFrom: number,
      ) => {
        const line = curveOf(seen);
        const out = Math.min(reach, Math.floor(room(seenFrom, -step, reach)));
        const many = acrossCounts(from, step, out, line);
        let most = out + 1;
        for (let o = 1; o < many.length - 1; o++) {
          if (many[o] > many[most]) most = o;
        }
        const far = follow(
          side(
            from,
            step,
            Math.min(SHIFT, out),
            (t) => line(t) + most - out - 1,
          ),
          from,
          step,
        );
        return far;
      };
      /**
       * Whether a side's line is one, not texture: against its texture
       * beside it (`textureOf`, `standing`; other lines there, `linesAmong`
       * over all of it, left out), along its own fit, read as far as the
       * side (all of it, its half, its quarter: a line seen only a little
       * way past the part stands out over the steps where it is), past
       * chance at one of them. Where it stands out most: its share
       * there, the deviation of its texture's, how far it was read. Null
       * when it is not surely a line, or its texture is not known.
       */
      const lineOf = (one: Side, from: number, step: number) => {
        // Its line held from within the ring's reach of the part (where it
        // comes out of it) and past the ring, or it does not come out of
        // the part (a bending line back in its band further on) or its fit
        // was read only where it was picked (a bending line's first few
        // pixels).
        if (
          !one.held ||
          Math.min(...one.held.map(([t]) => (t - from) * step)) > reach ||
          one.held.filter(([t, place]) => !within(ring, t, place)).length <
            enough
        )
          return null;
        const fit = curveOf(one);
        const lengths = [one.length, one.length / 2, one.length / 4]
          .map(Math.ceil)
          .filter((length) => length - BLEND >= enough);
        if (!lengths.length) return null;
        const stands = textureOf(from, step, fit, one.band, lengths);
        const lines = linesAmong(stands[0]);
        type Stood = { share: number; steps: number; spread: number };
        let best: (Stood & { length: number; whole: Stood | null }) | null =
          null;
        let whole: Stood | null = null;
        let most = 1;
        for (let k = 0; k < stands.length; k++) {
          if (stands[k].steps < enough / every) continue;
          const judged = standing(stands[k], lines);
          if (!judged?.stands) continue;
          const stood = {
            share: stands[k].share,
            steps: stands[k].steps,
            spread: judged.spread,
          };
          if (!k) whole = stood;
          if (judged.by >= most) {
            most = judged.by;
            best = { ...stood, length: lengths[k], whole: null };
          }
        }
        return best && { ...best, whole, fit };
      };
      // A side that crosses from one edge to the next is followed again
      // along the edge nearest the part, through it; followed again, it
      // is not a line.
      for (const [one, from] of [
        [before, t1],
        [after, t2],
      ] as const) {
        const near = one.held && crossing(one.held);
        if (!near) continue;
        if (again) {
          const [turned, distance] = along(near, from);
          restudy(turned, distance);
          continue each;
        }
        if (one === before) before = { ...before, held: null };
        else after = { ...after, held: null };
      }
      before = follow(before, t1, -1);
      after = follow(after, t2, 1);
      let beforeLine = lineOf(before, t1, -1);
      let afterLine = lineOf(after, t2, 1);
      // A side looked for round where the other side's line goes on is
      // taken for this one's when its line holds on half its steps or more
      // (what a bend carried off across the part meets is a piece of it),
      // is as strong, and is surely a line; one that held a line and was
      // not taken says something goes on there (`farHeld`).
      let farHeld = false;
      const taken = (far: Side, seen: Side, from: number, step: number) =>
        !!far.held &&
        far.many >= far.shown / 2 &&
        like(far, seen) &&
        lineOf(far, from, step);
      if (beforeLine && !afterLine) {
        const far = farOff(t2, 1, before, t1);
        const line = taken(far, before, t2, 1);
        if (line) [after, afterLine] = [far, line];
        else farHeld = !!far.held;
      }
      if (afterLine && !beforeLine) {
        const far = farOff(t1, -1, after, t2);
        const line = taken(far, after, t1, -1);
        if (line) [before, beforeLine] = [far, line];
        else farHeld = !!far.held;
      }
      if (!beforeLine && !afterLine) continue;
      let fits = fitLines(
        [beforeLine && before.held, afterLine && after.held].filter(
          (held): held is Points => !!held,
        ),
      );
      if (again && Math.abs(turnOf(fits[0])) > 0.5) {
        const [turned, distance] = along(fits[0], beforeLine ? t1 : t2);
        restudy(turned, distance);
        continue;
      }
      /**
       * Which side read the next line of a twin or a row (a try a little
       * off the line reads one on each side, or where the line has gone,
       * the side reads the next), when the sides are a shift apart. Each
       * side's own line, and the others there facing the same way: where
       * each side also has the other's line (as far across from its own
       * as the shift), both go on (`both`: nothing is said of this try,
       * another reads each on both sides); where one side has the other's
       * line beside its own and sees more lines than the other side, the
       * other side read the next line (`before`, `after`): the line has
       * gone there, not shifted.
       */
      const readNext = (sides: [Side, Side]) => {
        const [own, ownAfter] = sides.map(
          ({ held }) => fitLines([held as Points])[0],
        );
        const [shiftAfter, shiftBefore] = [
          ownAfter(t2) - own(t2),
          own(t1) - ownAfter(t1),
        ];
        if (Math.max(Math.abs(shiftAfter), Math.abs(shiftBefore)) < SHIFT_LEAST)
          return null;
        const [near, far] = [
          linesAcross(t1, -1, reach, own, true),
          linesAcross(t2, 1, reach, ownAfter, true),
        ];
        /** Whether `lines` have one `at` px across (within a pixel), a shift off. */
        const beside = (lines: number[], at: number) =>
          Math.abs(at) >= SHIFT_LEAST &&
          lines.some((o) => Math.abs(o - at) <= 1);
        if (beside(far, -shiftAfter) && beside(near, -shiftBefore))
          return 'both';
        if (beside(near, shiftAfter) && far.length < near.length)
          return 'after';
        if (beside(far, shiftBefore) && near.length < far.length)
          return 'before';
        return null;
      };
      if (beforeLine && afterLine) {
        const next = readNext([before, after]);
        if (next === 'both') continue;
        // The line has gone on the side that read the next: it is judged
        // as seen on the other.
        if (next === 'after') {
          after = { ...after, held: null };
          afterLine = null;
          fits = fitLines([before.held as Points]);
        } else if (next === 'before') {
          before = { ...before, held: null };
          beforeLine = null;
          fits = fitLines([after.held as Points]);
        }
      }
      if (!beforeLine || !afterLine) {
        // Seen on one side: it ends, if it is a line all along that side
        // (where it would go on is as far across the part: a line seen
        // only a little way, or texture's straight stretch, is not known to
        // go on that far), the picture goes on on the other, and its line
        // there does not stand out from that side's texture and holds on
        // surely fewer of the steps than on the side it is seen on, by the
        // deviations of their textures, or of their shares over as many
        // steps (binomially) when more (else it is only fainter there, or
        // not quite found).
        const was = !!beforeLine;
        const [seen, line] = beforeLine
          ? [before, beforeLine]
          : [after, afterLine as NonNullable<typeof afterLine>];
        // Where it would go on: along its side's curve (a bending line
        // goes on bending).
        const { fit } = line;
        const [from, to] = was ? [t1, t2] : [t2, t1];
        // Where it comes out and goes on a little way (a line that stops
        // within the ring), it does not end at the part: its edge held
        // on one line from where it comes out, on `enough` of the ring's
        // steps there.
        const out = (was ? after : before).held;
        const near = out?.filter(([t]) => Math.abs(t - to) <= reach);
        if (near && near.length >= enough) continue;
        const [there] = textureOf(to, was ? 1 : -1, fit, seen.band, [
          seen.length,
        ]);
        const other = standing(there, linesAmong(there));
        if (!other || there.steps < enough / every) continue;
        const { whole } = line;
        const gone =
          !!whole &&
          !other.stands &&
          there.share < THROUGH * whole.share &&
          whole.share - there.share >=
            SURE *
              Math.hypot(
                Math.max(whole.spread, binomial(whole.share, whole.steps)),
                Math.max(other.spread, binomial(there.share, there.steps)),
              );
        // And only where it is known where it would go on: it does not
        // bend across the part (its curve within `SHIFT` of its tangent
        // where it comes out: a bend's curve is read on one side only, and
        // carried as far again it misses where the line goes), and nothing
        // held a line round there on the other side. A line that goes on
        // is never said to end; one that bends and ends is not said.
        const slope = (fit(from + 1) - fit(from - 1)) / 2;
        const sure =
          Math.abs(fit(to) - fit(from) - slope * (to - from)) < SHIFT &&
          !farHeld;
        verdicts.push({
          kind: gone && sure ? 'ends' : 'unsure',
          sides: 1,
          angle: angleOf(fit),
          from: point(from, fit(from)),
          to: point(to, fit(to)),
          weight: seen.many,
          facing: facingOf(fit),
        });
        continue;
      }
      const [was, is] = fits;
      const weight = before.many + after.many;
      let sides: [Points, Points] = [
        before.held as Points,
        after.held as Points,
      ];
      // How far apart the sides are, read with its error: as one straight
      // line (`apartOf`), or where they surely head apart, as one gently
      // bending (`bentApartOf`), the line in the part along its curve:
      // its sides read again along their bend (read along a straight
      // line, a side leaves its band where the bend takes it out).
      const heads = headApart(sides, t2 - t1);
      let bent = heads ? bentApartOf(sides, (t1 + t2) / 2) : undefined;
      if (bent) {
        const { side: bend } = bent;
        const [again1, again2] = [
          side(t1, -1, before.band, (t) => bend(t, false)),
          side(t2, 1, after.band, (t) => bend(t, true)),
        ];
        if (again1.held && again2.held) {
          sides = [again1.held, again2.held];
          bent = bentApartOf(sides, (t1 + t2) / 2);
        }
        // A bend read along a way a little off its own at the part's
        // middle leans (one side's curve higher than the other's), and
        // the step takes some of it: it is followed again along its
        // tangent there, once.
        if (bent && again && Math.abs(turnOf(bent.tangent)) > 0.5) {
          const [turned, distance] = along(bent.tangent, (t1 + t2) / 2);
          restudy(turned, distance);
          continue;
        }
      }
      // Where it goes in and comes out, and each side's way: of its
      // sides' own lines where they head apart (one slope fits neither).
      const owns =
        sides[0] === before.held && sides[1] === after.held
          ? [beforeLine.fit, afterLine.fit]
          : sides.map((side) => fitLines([side])[0]);
      const [own, ownAfter] = heads ? owns : [was, is];
      const ends = {
        from: point(t1, own(t1)),
        to: point(t2, ownAfter(t2)),
        sideWays: owns.map((line) => ({
          angle: angleOf(line),
          facing: facingOf(line),
        })) as [Way, Way],
      };
      // Its way: a bending line's at the part's middle, so every try at
      // it (each picked along one side) says the same.
      const way = bent ? bent.tangent : was;
      const angle = angleOf(way);
      const faced = facingOf(way);
      if (bent === null) {
        verdicts.push({
          kind: 'unsure',
          sides: 2,
          angle,
          ...ends,
          weight,
          facing: faced,
        });
        continue;
      }
      const apart = bent ?? apartOf(sides);
      const shift = apart ? apart.gap : is((t1 + t2) / 2) - was((t1 + t2) / 2);
      if (Math.abs(shift) >= SHIFT_LEAST) {
        // Not surely apart, or apart by half the gap between the sides'
        // lines or more (on the side whose lines keep their gap: the sides
        // may be two of a row, followed a little off theirs), or bending
        // with a side whose line along the bend stops short of `FOLLOWED`
        // of the way it was read (the bend, read through both sides, misses
        // its far end, and the step takes up the miss; a side short of
        // steps all along is only in texture): neither shifted nor surely
        // going on, so nothing is said of it.
        const along = (held: Points, from: number, length: number) =>
          Math.max(...held.map(([t]) => Math.abs(t - from))) >=
          FOLLOWED * length;
        const sure =
          !!apart &&
          Math.abs(shift) >= sureFor(apart.free) * apart.error &&
          Math.abs(shift) <
            Math.max(room(t1, -1, reach, was), room(t2, 1, reach, is)) &&
          (!bent ||
            (along(sides[0], t1, before.length) &&
              along(sides[1], t2, after.length)));
        verdicts.push({
          kind: sure ? 'shifted' : 'unsure',
          sides: 2,
          angle,
          ...ends,
          ...(sure ? { offset: Math.round(Math.abs(shift) * 10) / 10 } : {}),
          weight,
          facing: faced,
        });
        continue;
      }
      // Gone inside: its edge found on surely fewer of the steps there
      // than on its sides.
      const inside: number[] = [];
      for (let t = t1; t <= t2; t++) {
        inside.push(
          holdsAt(t, bent ? bent.curve(t) : (was(t) + is(t)) / 2) ? 1 : 0,
        );
      }
      verdicts.push({
        kind: surelyFewer(inside, [...before.holds, ...after.holds])
          ? 'missing'
          : 'goes on',
        sides: 2,
        angle,
        ...ends,
        weight,
        facing: faced,
      });
    }
  };
  const out: Verdict[][] = [];
  for (let i = 0; i < job.tries.length; i += 2) {
    verdicts = [];
    study(job.tries[i], job.tries[i + 1], true);
    out.push(verdicts);
  }
  return out;
}

/**
 * How far past a part a line through it is read: as far as the part is
 * across (a side as long as the line is in it), at least a reach past
 * where it leaves the ring (`ALONG_RING` of them at most); and across it,
 * its windows of texture (`WINDOWS`), or a side looked for as far as the
 * ring's reach, and a pixel either way. The part's box, in the picture's
 * pixels, grown by that.
 */
function aroundOf(
  inside: Box,
  box: { x: number; y: number },
  whole: { width: number; height: number },
  reach: number,
): StudyJob['around'] {
  const across = Math.max(reach, SHIFT + WINDOWS * (2 * SHIFT + 1)) + 3;
  const far =
    Math.max(
      Math.ceil(Math.hypot(inside.width, inside.height)),
      (ALONG_RING + 1) * reach,
    ) + across;
  return {
    x0: Math.max(0, box.x + inside.x - far),
    y0: Math.max(0, box.y + inside.y - far),
    x1: Math.min(whole.width, box.x + inside.x + inside.width + far),
    y1: Math.min(whole.height, box.y + inside.y + inside.height + far),
  };
}

/**
 * The tries (Hough lines, by index) grouped by the line they read: within
 * 3° of each other's direction (either way it faces) and `2 SHIFT` px of
 * each other across at the part's middle, so a line's two edges and its
 * directions a degree or two off are one group. In the order found.
 */
function groupTries(
  found: { theta: number; rho: number }[],
  inside: Box,
): number[][] {
  const [cx, cy] = [inside.x + inside.width / 2, inside.y + inside.height / 2];
  const lines = found.map(({ theta, rho }) => {
    const [angle, distance] = theta >= 180 ? [theta - 180, -rho] : [theta, rho];
    const r = (angle * Math.PI) / 180;
    return { angle, off: cx * Math.cos(r) + cy * Math.sin(r) - distance };
  });
  const groups: number[][] = [];
  lines.forEach((line, i) => {
    const group = groups.find((each) =>
      each.some(
        (j) =>
          turnBetween(line.angle, lines[j].angle) <= 3 &&
          Math.abs(line.off - lines[j].off) <= 2 * SHIFT,
      ),
    );
    if (group) group.push(i);
    else groups.push([i]);
  });
  return groups;
}

/** `studyTries` as a task: each job reads what is round the part of the picture and the part's masks, and returns its verdicts. */
export const lineStudyTask = task('line-study', studyTries, {
  reads: (j) => [j.region, j.part, j.ring, j.nearPart].map(allOf),
  writes: returnsOnly,
});

/**
 * What is round a part of `picture` (`around`, three pixels more where
 * the picture goes on): its pixels, on shared memory when the work is.
 */
function regionOf(picture: Pixels, around: StudyJob['around'], cut: Cut) {
  const x = Math.max(0, around.x0 - 3);
  const y = Math.max(0, around.y0 - 3);
  const width = Math.min(picture.width, around.x1 + 3) - x;
  const height = Math.min(picture.height, around.y1 + 3) - y;
  const region = make(Uint8ClampedArray, width * height * 4, cut);
  for (let row = 0; row < height; row++) {
    const from = ((y + row) * picture.width + x) * 4;
    region.set(picture.data.subarray(from, from + width * 4), row * width * 4);
  }
  return {
    region,
    regionX: x,
    regionY: y,
    regionWidth: width,
    regionHeight: height,
  };
}

/**
 * Where `part` breaks a straight line: each line the edges in a ring
 * around the part (a twentieth of the shorter side, at least 16 px) hold,
 * followed across the part. On each side, read as far past the part as
 * the line is in it (at least the ring's reach), the line's edge (facing
 * its way, its direction ±8°) is found step by step within `SHIFT` px
 * across (every top of its strength there, the ones on one straight line
 * kept, within `STRAY` px of their fit). A side is a line when its edge
 * holds on 40 % of the ring's reach (`SIDE`), comes out of the part and
 * goes on past the ring, and holds there surely more often than the
 * picture's own texture holds a line beside it (`WINDOWS` as wide either
 * side, at its whole length, half or quarter: `lineOf`); a side that
 * crosses from one edge to the next (a twin's, a row's) is read again
 * along the near one. The two sides' fits are met in the part's middle,
 * so a line's slight turn from the Hough's whole degrees costs nothing
 * however wide the part. A side not found near is looked for as far as
 * the ring's reach (a line shifted further). A line is said to be shifted
 * only when its sides are surely apart (`apartOf`, by `SHIFT_LEAST` or
 * more, less than half the gap to the next of a row); sides that surely
 * head apart are a line bending (a lens's barrel, a road), read again
 * along their bend and met as one curve (`bentApartOf`). It is said to
 * end only when its seen side stands out from texture all its length,
 * the other side surely does not, it does not come out and stop within
 * the ring, and its other edge is not followed out; to be missing inside
 * only when its edge is surely rarer there. Each verdict is kept only
 * when every try at the same edge says so (`SURE`); otherwise nothing is
 * said of it: on texture a faint
 * line is read only roughly, and not quite found on every side. Lines
 * seen on one side only are said to end only where the picture goes on
 * past the part on the other; what the part is meant to hide (a pole
 * that stops at a car) is for whoever reads it to judge. A problem when
 * the part is not the picture's size.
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

/** `linesOfPart` as a plan: the edges round the part, the lines they vote for, and following each line across the part (its tries together: `lineStudyTask`) are batches. */
export function* linesPlan(
  { reading, part, reach, ringPlan }: PartReading,
  picture: Pixels,
): Plan<LineBreak[]> {
  const { width, height } = reading.picture;
  const { box, whole } = reading;
  const edges = yield* edgesPlan(reading);
  // What a side's texture is read clear of: the part and the pixels
  // blending into it.
  const nearPart = yield* growPlan(part, width, height, BLEND, reading.cut);
  // Where the lines are voted for: a side is judged a line past it.
  const ring = yield* ringPlan();
  const enough = reach * SIDE;
  const found = yield* houghPlan(
    edges,
    ring,
    width,
    height,
    enough * 2,
    reading.cut,
  );
  // Each line's tries (its edges, the directions a degree or two off)
  // studied together, so the picture's edges round it are read once.
  // The part's box in the crop (its middle is where tries are told apart).
  const inside = maskBox(part, width, height) ?? { x: 0, y: 0, width, height };
  const groups = groupTries(found, inside);
  const around = aroundOf(inside, box, whole, reach);
  const region = regionOf(picture, around, reading.cut);
  const studied = (yield batch(
    lineStudyTask,
    groups.map((group) => ({
      ...region,
      wholeWidth: whole.width,
      wholeHeight: whole.height,
      part,
      ring,
      nearPart,
      width,
      height,
      box: { x: box.x, y: box.y },
      reach,
      inside,
      around,
      tries: group.flatMap((i) => [found[i].theta, found[i].rho]),
    })),
  )) as Verdict[][][];
  const byTry: Verdict[][] = [];
  groups.forEach((group, g) => {
    group.forEach((i, k) => {
      byTry[i] = studied[g][k];
    });
  });
  const verdicts = byTry.flat();
  // One verdict each edge. An edge is found from many Hough lines (its
  // halves, when shifted; the directions a degree or two off), and each
  // try meets where its fits are: of the tries that read the same edge
  // (`sameEdge`), the one that read most of it (its held steps) is its
  // verdict, so an edge that ends on one side and is found shifted from
  // both is shifted, and one not surely shifted says nothing.
  const apart = (a: LineBreak['from'], b: LineBreak['from']) =>
    Math.hypot((a.x - b.x) * whole.width, (a.y - b.y) * whole.height);
  /** How far (px) `p` is across the line through `on` at `angle`. */
  const offLine = (
    p: LineBreak['from'],
    on: LineBreak['from'],
    angle: number,
  ) => {
    const r = (angle * Math.PI) / 180;
    return Math.abs(
      (p.y - on.y) * whole.height * Math.cos(r) -
        (p.x - on.x) * whole.width * Math.sin(r),
    );
  };
  /** `one`'s way where `other` goes in. */
  const wayOf = (one: Verdict, other: Verdict): Way =>
    one.sideWays && other.sides === 1
      ? one.sideWays[
          apart(other.from, one.from) <= apart(other.from, one.to) ? 0 : 1
        ]
      : one;
  /**
   * Whether two tries read the same edge: facing the same way, and what
   * each read on the other's lines, within `STRAY`: of a try seen on both
   * sides, where it goes in and comes out; of a try seen on one, where it
   * goes in (its other end is only where its line would go on), and on its
   * line only the other's end nearest that. The next edge of a twin line
   * or a row, however near, faces the other way or is further across. A
   * try seen on one side is compared with the side of one seen on both
   * nearest where it goes in: a bending line's sides head their own ways.
   */
  const sameEdge = (a: Verdict, b: Verdict) => {
    /** Whether what `other` read is on `one`'s lines. */
    const readOn = (one: Verdict, other: Verdict) => {
      const read = other.sides === 2 ? [other.from, other.to] : [other.from];
      if (one.sides === 1) {
        const nearest = read.reduce((x, y) =>
          apart(x, one.from) <= apart(y, one.from) ? x : y,
        );
        return offLine(nearest, one.from, one.angle) <= STRAY;
      }
      // Each read point against the line through `one`'s ends, at each
      // side's own direction against a try seen on one side.
      const [near, far] =
        other.sides === 1 && one.sideWays
          ? one.sideWays.map(({ angle }) => angle)
          : [one.angle, one.angle];
      return read.every(
        (p) =>
          offLine(p, one.from, near) <= STRAY ||
          offLine(p, one.to, far) <= STRAY,
      );
    };
    const [wayA, wayB] = [wayOf(a, b), wayOf(b, a)];
    return (
      turnBetween(wayA.facing, wayB.facing, 360) <= TURN &&
      turnBetween(wayA.angle, wayB.angle) <= 3 &&
      readOn(a, b) &&
      readOn(b, a)
    );
  };
  /**
   * Whether two breaks are of one line: within 3° of each other's
   * direction, each one's ends within `2 SHIFT` px across of the other's
   * line (through either of its ends: a shifted line's sides are apart),
   * and overlapping along it. Its two edges, where it crosses the part's
   * edge at a slant, go in and come out far apart along it.
   */
  const oneLine = (a: LineBreak, b: LineBreak) => {
    if (turnBetween(a.angle, b.angle) > 3) return false;
    const on = (one: LineBreak, other: LineBreak) =>
      [other.from, other.to].every(
        (p) =>
          offLine(p, one.from, one.angle) <= 2 * SHIFT ||
          offLine(p, one.to, one.angle) <= 2 * SHIFT,
      );
    const r = (a.angle * Math.PI) / 180;
    const along = (p: LineBreak['from']) =>
      p.x * whole.width * Math.cos(r) + p.y * whole.height * Math.sin(r);
    const [a1, a2] = [along(a.from), along(a.to)].sort((x, y) => x - y);
    const [b1, b2] = [along(b.from), along(b.to)].sort((x, y) => x - y);
    return on(a, b) && on(b, a) && a1 <= b2 && b1 <= a2;
  };
  const order = verdicts
    .map((_, i) => i)
    .sort((a, b) => verdicts[b].weight - verdicts[a].weight || a - b);
  // That it is gone (missing, or ends) only when every try at the edge
  // says so: an edge not found is weaker than one found, and a try that
  // found it through, or on both sides, leaves it unsure.
  const gone = (kind: Verdict['kind']) => kind === 'missing' || kind === 'ends';
  const judged = new Set<number>();
  const kept: number[] = [];
  for (const i of order) {
    if (judged.has(i)) continue;
    const tries = order.filter((j) => sameEdge(verdicts[i], verdicts[j]));
    for (const j of tries) judged.add(j);
    if (gone(verdicts[i].kind) && !tries.every((j) => gone(verdicts[j].kind)))
      continue;
    // An end seen from one side, where the line's other edge (facing the
    // other way, as far across as a line is wide: `SHIFT`, past which
    // each edge is judged as a line; the nearest such, as the next of a
    // row may be as near) is followed out on both: the edge not quite
    // followed (a bend took it out of its band).
    const one = verdicts[i];
    if (one.kind === 'ends') {
      let partner: Verdict | null = null;
      let nearest = SHIFT;
      for (const other of verdicts) {
        const [mine, theirs] = [wayOf(one, other), wayOf(other, one)];
        if (
          turnBetween(mine.facing, theirs.facing, 360) < 180 - TURN ||
          turnBetween(mine.angle, theirs.angle) > 3
        )
          continue;
        const off = offLine(
          one.from,
          apart(one.from, other.from) <= apart(one.from, other.to)
            ? other.from
            : other.to,
          theirs.angle,
        );
        if (off <= nearest) [partner, nearest] = [other, off];
      }
      if (partner && partner.sides === 2 && !gone(partner.kind)) continue;
    }
    kept.push(i);
  }
  const rounded = ({ x, y }: LineBreak['from']) => ({
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
  });
  const breaks: LineBreak[] = kept
    .sort((a, b) => a - b)
    .map((i) => verdicts[i])
    .flatMap(({ kind, sides, weight, facing, sideWays, from, to, ...rest }) =>
      kind === 'unsure' || kind === 'goes on'
        ? []
        : [{ kind, ...rest, from: rounded(from), to: rounded(to) }],
    );
  // One break each line: a line wider than `SHIFT` is judged at each of
  // its edges; a line that ends seen from one side and breaks otherwise
  // seen from both is that.
  return breaks.filter(
    (one, i) =>
      !breaks.some(
        (other, j) =>
          j !== i &&
          oneLine(one, other) &&
          (one.kind === 'ends'
            ? other.kind !== 'ends' || j < i
            : other.kind !== 'ends' && j < i),
      ),
  );
}
