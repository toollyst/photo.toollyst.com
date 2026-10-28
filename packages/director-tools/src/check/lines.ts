// Whether the straight lines around a part of a picture go on through it:
// a rail, a curb, a lane line, a wall's edge. One that comes out of the
// part shifted, goes into it and never comes out, or comes out but is gone
// inside, is what a viewer's eye catches first. Found from the edges just
// around the part (a Hough transform), then on each side the edge itself
// fitted with a straight line and the two met in the part's middle. Pure;
// what it takes is in scales.ts.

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
  blurPlan,
  type Mask,
  type MeasureProblem,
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
 * How many of its standard errors a break is past chance, to be said
 * (one-sided, about once in a thousand): a shift this many of its
 * (`apartError`), so a line on texture is not said to be shifted by where
 * the texture puts its edge; an end, its edge this many fewer on the side
 * it ends on (`surelyFewer`), so a faint line not quite found on one side
 * is not said to end.
 */
const SURE = 3;
/**
 * A side's least share of the ring's reach on the line holding its edge,
 * to count as there: under half, so a side crossed or in shadow for part
 * of the way still counts; at the least reach (16 px) still six points on
 * one straight line, which texture alone seldom makes.
 */
const SIDE = 0.4;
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

/** The turn between two directions, `round` 180 for lines, 360 for edges facing one way. */
const turnBetween = (a: number, b: number, round = 180) => {
  const d = Math.abs(a - b) % round;
  return Math.min(d, round - d);
};

/** A Hough line: the direction its edges face (0–360°), its distance from the corner along it, and its votes. */
type Voted = { theta: number; rho: number; votes: number };

/**
 * The votes of the ring's edges for the lines of directions `from`–`to`
 * (whole degrees; each edge for its own direction and `TURN` either
 * side, as far as a side's edge is followed: on texture a faint edge's
 * direction wanders),
 * each line's counted with those a pixel either side of it into `near`
 * (`span` distances each, from −`diagonal`): an edge's place is known to
 * about a pixel, and rounding splits a line's votes between two
 * distances. Whole numbers, so the same however the directions are
 * shared out.
 */
export function voteRows({
  strength,
  angle,
  ring,
  width,
  height,
  diagonal,
  near,
  from,
  to,
}: {
  strength: Float32Array;
  angle: Float32Array;
  ring: Mask;
  width: number;
  height: number;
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
  for (let p = 0; p < width * height; p++) {
    if (!ring[p] || !strength[p]) continue;
    const x = p % width;
    const y = (p - x) / width;
    const own = Math.round(angle[p]);
    for (let t = own - TURN; t <= own + TURN; t++) {
      const theta = (t + 360) % 360;
      if (theta < from || theta >= to) continue;
      const rho = Math.round(x * cos[theta] + y * sin[theta]) + diagonal;
      votes[(theta - from) * span + rho] += 1;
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

/** `voteRows` as a task: each job reads every edge of the ring, and writes its directions. */
export const votesTask = task('votes', voteRows, {
  reads: (j) => [j.strength, j.angle, j.ring].map(allOf),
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

/** The strongest lines (the direction their edges face, 0–360°, and their distance from the corner along it) the ring's edges vote for. */
function* houghPlan(
  edges: Edges,
  ring: Mask,
  width: number,
  height: number,
  least: number,
  cut: Cut,
): Plan<Voted[]> {
  const diagonal = Math.ceil(Math.hypot(width, height));
  const near = make(Float32Array, 360 * (diagonal * 2 + 1), cut);
  const turns = rangesOf(360, cut.bands);
  yield batch(
    votesTask,
    turns.map(([from, to]) => ({
      ...edges,
      ring,
      width,
      height,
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
  return found
    .flat()
    .sort((a, b) => b.votes - a.votes)
    .slice(0, 32);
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
 * The standard error of how far apart two sides' fits (`fitLines`, one
 * slope) are: each side's place (a median's: 1.25 times a mean's) and
 * the slope's, which carries across the distance between the sides. On
 * texture an edge's measured place wanders together over a few pixels,
 * so a side's points count as many as their scatter's lag-one
 * correlation leaves apart; a side a ring's reach long then reads the
 * slope only roughly, and over the part's width that is pixels.
 */
function apartError(groups: [Points, Points], fits: ((t: number) => number)[]) {
  let slopeWeight = 0;
  const sides = groups.map((points, g) => {
    const n = points.length;
    const off = points.map(([t, o]) => o - fits[g](t));
    let mean = 0;
    let at = 0;
    for (let i = 0; i < n; i++) {
      mean += off[i] / n;
      at += points[i][0] / n;
    }
    let spread = 0;
    let together = 0;
    let along = 0;
    for (let i = 0; i < n; i++) {
      spread += (off[i] - mean) ** 2;
      if (i) together += (off[i] - mean) * (off[i - 1] - mean);
      along += (points[i][0] - at) ** 2;
    }
    const variance = Math.max(spread / n, 1e-12);
    const lag = Math.min(0.9, Math.max(0, together / n / variance));
    const apart = Math.max(2, (n * (1 - lag)) / (1 + lag));
    slopeWeight += (apart / n) * (along / variance);
    return { place: (1.25 ** 2 * variance) / apart, at };
  });
  const lever = sides[1].at - sides[0].at;
  return Math.sqrt(sides[0].place + sides[1].place + lever ** 2 / slopeWeight);
}

/**
 * Whether `few` of `of` is surely a smaller share than `many` of `out`:
 * `SURE` standard errors of the difference, the two shares pooled.
 */
function surelyFewer(few: number, of: number, many: number, out: number) {
  if (!of || !out) return false;
  const pooled = (few + many) / (of + out);
  const error = Math.sqrt(pooled * (1 - pooled) * (1 / of + 1 / out));
  return many / out - few / of >= SURE * error;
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
 * followed across the part. On each side, the line's edge (facing its
 * way, its direction ±8°) is found step by step within `SHIFT` px across
 * (every top of its strength there, the ones on one straight line kept)
 * and fitted with a straight line; it counts when it holds on 40 % of the
 * ring's reach and keeps within `STRAY` px of the fit. The two sides'
 * fits are met in the part's middle, so a line's slight turn from the
 * Hough's whole degrees costs nothing however wide the part. A side not
 * found near is looked for as far as the ring's reach (a line shifted
 * further). A line is said to be shifted only when its sides are surely
 * apart, and to end only when its edge is surely rarer on the other side
 * (`SURE`): on texture a side a ring's reach long reads its line's slope
 * only roughly, and a faint line is not quite found on every side. Lines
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
  return around ? linesOfPart(around) : [];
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
  return around ? runPlanOn(linesPlan(around), runner) : [];
}

/** `lineBreaks` of a part's reading, which the other measures of the part share. */
export const linesOfPart = (around: PartReading): LineBreak[] =>
  runPlan(linesPlan(around));

/** `linesOfPart` as a plan: the edges and the lines they vote for are batches, following the lines is not. */
export function* linesPlan({
  reading,
  part,
  reach,
  ringPlan,
}: PartReading): Plan<LineBreak[]> {
  const { width, height } = reading.picture;
  const { box, whole } = reading;
  const edges = yield* edgesPlan(reading);
  const enough = reach * SIDE;
  const breaks: LineBreak[] = [];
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
    const at = (t: number, offset = 0) => {
      const x = Math.round(rho * nx + t * dx + offset * nx);
      const y = Math.round(rho * ny + t * dy + offset * ny);
      return x < 1 || y < 1 || x >= width - 1 || y >= height - 1
        ? -1
        : y * width + x;
    };
    /** This line's edge's strength at t, `offset` across; 0 when none faces its way. */
    const facing = (t: number, offset: number) => {
      const p = at(t, offset);
      return p >= 0 &&
        edges.strength[p] >= EDGE &&
        turnBetween(edges.angle[p], theta, 360) <= TURN
        ? edges.strength[p]
        : 0;
    };
    /** This line's edge's strength at t, `offset` across, between the four nearest pixels (bilinear); 0 where none faces its way, NaN where they reach the picture's border pixels (whose strength is read from the border repeated). */
    const strengthAt = (t: number, offset: number) => {
      const fx = rho * nx + t * dx + offset * nx;
      const fy = rho * ny + t * dy + offset * ny;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      if (x0 < 1 || y0 < 1 || x0 >= width - 2 || y0 >= height - 2)
        return Number.NaN;
      const ax = fx - x0;
      const ay = fy - y0;
      const s = (x: number, y: number) => {
        const p = y * width + x;
        return edges.strength[p] >= EDGE &&
          turnBetween(edges.angle[p], theta, 360) <= TURN
          ? edges.strength[p]
          : 0;
      };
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
    /** Whether an edge of this line is within a pixel of it at t. */
    const edgeAt = (t: number, offset: number) =>
      facing(t, offset - 1) > 0 ||
      facing(t, offset) > 0 ||
      facing(t, offset + 1) > 0;
    /** Where `across` px from the line at t is, 0–1 of the whole picture. */
    const point = (t: number, across: number) => ({
      x:
        Math.round(
          ((box.x + rho * nx + t * dx + across * nx) / whole.width) * 1000,
        ) / 1000,
      y:
        Math.round(
          ((box.y + rho * ny + t * dy + across * ny) / whole.height) * 1000,
        ) / 1000,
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
      const p = at(t);
      const inside = p >= 0 && part[p] > 127;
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
       * How many steps its line holds on (`many`, held when `enough`), how
       * much of its reach is in the picture, and how strong its edge is
       * (on the line).
       */
      const side = (
        from: number,
        step: number,
        band: number,
        around: (t: number) => number = () => 0,
      ) => {
        const points: [number, number][] = [];
        const strengths = new Map<[number, number], number>();
        let shown = 0;
        for (let i = BLEND; i <= reach; i++) {
          const t = from + step * i;
          if (at(t) < 0) continue;
          const middle = Math.round(around(t));
          // Shown when all the band is read: an edge past the picture's
          // border pixels may have gone on there.
          if (
            !Number.isNaN(
              strengthAt(t, middle - band - 1) +
                strengthAt(t, middle + band + 1),
            )
          )
            shown++;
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
        return {
          held: held.length >= enough ? held : null,
          many: held.length,
          shown,
          strength: median(held.map((point) => strengths.get(point) ?? 0)),
        };
      };
      /**
       * How far across a side's edge may be looked for, of what is within
       * `out` px of the line: rows of bricks, stairs and lane lines
       * repeat, and past half the gap between two of the side's lines
       * (facing this way, each within a pixel of an edge on `enough` of
       * its steps) the next one is as near.
       */
      const room = (from: number, step: number, out: number) => {
        const many = new Uint16Array(2 * out + 3);
        for (let i = BLEND; i <= reach; i++) {
          const t = from + step * i;
          if (at(t) < 0) continue;
          for (let o = -out - 1; o <= out + 1; o++) {
            if (facing(t, o) > 0) {
              many[o + out]++;
              many[o + out + 1]++;
              many[o + out + 2]++;
            }
          }
        }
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
      // cannot be told which it is), and is the line's only when it is
      // about as strong.
      type Side = ReturnType<typeof side>;
      const like = (one: Side, other: Side) =>
        one.strength <= other.strength * LIKE &&
        other.strength <= one.strength * LIKE;
      if (before.held && !after.held) {
        const [line] = fitLines([before.held]);
        const out = Math.min(reach, room(t1, -1, reach));
        const far = side(t2, 1, out, line);
        if (!far.held || like(far, before)) after = far;
      }
      if (after.held && !before.held) {
        const [line] = fitLines([after.held]);
        const out = Math.min(reach, room(t2, 1, reach));
        const far = side(t1, -1, out, line);
        if (!far.held || like(far, after)) before = far;
      }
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
        // Seen on one side: it ends, if the picture goes on on the other.
        const was = !!before.held;
        const [seen, other] = was ? [before, after] : [after, before];
        if (other.shown < enough) continue;
        const [fit] = fits;
        const [from, to] = was ? [t1, t2] : [t2, t1];
        // The other side's best straight line held on as many of its steps
        // as chance allows: then it is only not quite found there.
        if (!surelyFewer(other.many, other.shown, seen.many, seen.shown)) {
          continue;
        }
        breaks.push({
          kind: 'ends',
          angle: angleOf(fit),
          from: point(from, fit(from)),
          to: point(to, fit(to)),
        });
        continue;
      }
      const [was, is] = fits;
      const angle = angleOf(was);
      const ends = { from: point(t1, was(t1)), to: point(t2, is(t2)) };
      const shift = is((t1 + t2) / 2) - was((t1 + t2) / 2);
      if (Math.abs(shift) >= SHIFT_LEAST) {
        // Not surely apart: neither shifted nor surely going on, so
        // nothing is said.
        if (
          Math.abs(shift) >=
          SURE * apartError([before.held, after.held], fits)
        ) {
          breaks.push({
            kind: 'shifted',
            angle,
            ...ends,
            offset: Math.round(Math.abs(shift) * 10) / 10,
          });
        }
        continue;
      }
      let held = 0;
      for (let t = t1; t <= t2; t++) {
        const across = Math.round((was(t) + is(t)) / 2);
        if (edgeAt(t, across)) held++;
      }
      if (held / (t2 - t1 + 1) < THROUGH) {
        breaks.push({ kind: 'missing', angle, ...ends });
      }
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
  // One break each. A line is found from many Hough lines (its two edges,
  // a thin line's facing apart; its halves, when shifted; the directions
  // a degree or two off): each break is where its fits are, so they meet.
  // A line that ends on one side and is found shifted from the other is
  // shifted.
  const apart = (a: LineBreak['from'], b: LineBreak['from']) =>
    Math.hypot((a.x - b.x) * whole.width, (a.y - b.y) * whole.height);
  const near = (a: LineBreak['from'], b: LineBreak['from']) =>
    apart(a, b) <= 2 * SHIFT;
  const same = (a: LineBreak, b: LineBreak) =>
    turnBetween(a.angle, b.angle) <= 3 &&
    (a.kind === 'ends' || b.kind === 'ends'
      ? near(a.from, b.from) || near(a.from, b.to) || near(a.to, b.from)
      : (near(a.from, b.from) && near(a.to, b.to)) ||
        (near(a.from, b.to) && near(a.to, b.from)));
  return breaks.filter(
    (one, i) =>
      !breaks.some(
        (other, j) =>
          j !== i &&
          same(one, other) &&
          (one.kind === 'ends'
            ? other.kind !== 'ends' || j < i
            : other.kind !== 'ends' && j < i),
      ),
  );
}
