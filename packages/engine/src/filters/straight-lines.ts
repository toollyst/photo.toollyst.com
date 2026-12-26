/*
 * The straight lines of a picture, long enough for an eye to go by: what a
 * photo is made level by (what stands its walls up is `gather.ts`). A Hough
 * transform (expired US3069654): each edge pixel votes for the lines it
 * may lie on, but only those within a few degrees of the way its own edge
 * runs. Long lines count far more than many short ones, and one that is
 * short, or no clearer than another, is no answer: better none than a
 * wrong one. Pure.
 */

/** A picture in gray, 0–255 a pixel, row by row. */
export type Gray = {
  width: number;
  height: number;
  data: ArrayLike<number>;
};

/** Which way lines run: across, or up and down. */
type Family = 'level' | 'upright';

/** The long side the lines are first looked for on. */
const COARSE = 512;
/** An edge pixel this strong counts (0–255 across it). */
const EDGE = 4;
/** An edge votes for lines this near the way it runs, in degrees. */
const NEAR = 4;
/** Turns looked at, each way, and how far apart, in degrees. */
const REACH = 15;
const STEP = 0.2;
/** The longest line, as a share of the side it runs along, for there to be an answer. */
const LONG = 0.44;
/** So many times clearer than any turn this far off it (degrees). */
const CLEARER = 1.3;
const APART = 2;

type Edges = {
  /** Each edge pixel, from the middle of the picture. */
  x: Float32Array;
  y: Float32Array;
  /** The turn of the way it runs, from its family's, in degrees: more is clockwise. */
  turn: Float32Array;
  count: number;
};

/** Numbers of ±0.5 that look like no pattern, the same each time. */
function shaker(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 0) / 4294967296 - 0.5;
  };
}

/**
 * The edges of a picture that run within `reach` degrees of `about` (from
 * level, or upright). Each place is shaken within its pixel, or the grid
 * itself would be the clearest line.
 */
function edgesOf(
  { width, height, data }: Gray,
  family: Family,
  about: number,
  reach: number,
): Edges {
  const x: number[] = [];
  const y: number[] = [];
  const turn: number[] = [];
  const shake = shaker(1);
  for (let v = 1; v < height - 1; v++) {
    for (let u = 1; u < width - 1; u++) {
      const i = v * width + u;
      const [a, b, c] = [
        data[i - width - 1],
        data[i - width],
        data[i - width + 1],
      ];
      const [d, e] = [data[i - 1], data[i + 1]];
      const [f, g, h] = [
        data[i + width - 1],
        data[i + width],
        data[i + width + 1],
      ];
      const across = (c + 2 * e + h - a - 2 * d - f) / 8;
      const down = (f + 2 * g + h - a - 2 * b - c) / 8;
      if (Math.hypot(across, down) <= EDGE) continue;
      const way =
        family === 'level'
          ? Math.atan2(-across, down)
          : Math.atan2(down, across);
      let degrees = (way * 180) / Math.PI;
      if (degrees > 90) degrees -= 180;
      else if (degrees <= -90) degrees += 180;
      if (Math.abs(degrees - about) > reach) continue;
      x.push(u - width / 2 + shake());
      y.push(v - height / 2 + shake());
      turn.push(degrees);
    }
  }
  return {
    x: Float32Array.from(x),
    y: Float32Array.from(y),
    turn: Float32Array.from(turn),
    count: x.length,
  };
}

/** The votes for lines at one turn, by how far each is from the middle (px, the middle's at `half`). */
function votesAt(
  edges: Edges,
  family: Family,
  degrees: number,
  votes: Float64Array,
): void {
  votes.fill(0);
  const half = votes.length >> 1;
  const cos = Math.cos((degrees * Math.PI) / 180);
  const sin = Math.sin((degrees * Math.PI) / 180);
  const { x, y, turn, count } = edges;
  for (let i = 0; i < count; i++) {
    if (Math.abs(turn[i] - degrees) >= NEAR) continue;
    const from =
      family === 'level' ? y[i] * cos - x[i] * sin : x[i] * cos + y[i] * sin;
    votes[Math.round(from + half)]++;
  }
}

const roomFor = ({ width, height }: Gray) =>
  new Float64Array(2 * Math.ceil(Math.hypot(width, height) / 2) + 5);

/** How much lines there are at one turn: the cube of each one's length, and the longest. */
function clearness(votes: Float64Array): { sum: number; longest: number } {
  let sum = 0;
  let longest = 0;
  for (const votesFor of votes) {
    sum += votesFor ** 3;
    if (votesFor > longest) longest = votesFor;
  }
  return { sum, longest };
}

/** A picture made smaller by whole pixels, each the mean of those it is made of. */
function smaller(picture: Gray, longSide: number): Gray {
  const by = Math.floor(
    Math.max(picture.width, picture.height) / longSide + 1e-6,
  );
  if (by <= 1) return picture;
  const width = Math.floor(picture.width / by);
  const height = Math.floor(picture.height / by);
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let v = 0; v < by; v++) {
        const row = (y * by + v) * picture.width + x * by;
        for (let u = 0; u < by; u++) sum += picture.data[row + u];
      }
      data[y * width + x] = sum / (by * by);
    }
  }
  return { width, height, data };
}

/** How clear lines are at each of these turns, both ways together, and the longest of either, as a share of its side. */
function clearnessAt(
  picture: Gray,
  about: number,
  turns: readonly number[],
): { sum: number; longest: number }[] {
  const reach = NEAR + Math.max(...turns.map((turn) => Math.abs(turn - about)));
  const votes = roomFor(picture);
  const all = turns.map(() => ({ sum: 0, longest: 0 }));
  for (const family of ['level', 'upright'] as const) {
    const side = family === 'level' ? picture.width : picture.height;
    const edges = edgesOf(picture, family, about, reach);
    turns.forEach((turn, k) => {
      votesAt(edges, family, turn, votes);
      const { sum, longest } = clearness(votes);
      all[k].sum += sum / side ** 3;
      all[k].longest = Math.max(all[k].longest, longest / side);
    });
  }
  return all;
}

const range = (from: number, to: number, step: number) =>
  Array.from(
    { length: Math.round((to - from) / step) + 1 },
    (_, k) => from + k * step,
  );

const clearest = (all: readonly { sum: number }[]) =>
  all.reduce((best, { sum }, k) => (sum > all[best].sum ? k : best), 0);

/** The top of the curve through a clearest turn and the two beside it. */
function topOf(
  turns: readonly number[],
  all: readonly { sum: number }[],
  at: number,
): number {
  if (at === 0 || at === all.length - 1) return turns[at];
  const [before, here, after] = [all[at - 1].sum, all[at].sum, all[at + 1].sum];
  const bend = before - 2 * here + after;
  const off = bend < 0 ? (before - after) / (2 * bend) : 0;
  return turns[at] + off * (turns[1] - turns[0]);
}

/** What a turn found on a small picture is looked at again on, and how finely. */
const FINER = [
  { longSide: 1024, reach: 0.4, step: 0.05 },
  { longSide: 2048, reach: 0.1, step: 0.02 },
] as const;

/**
 * How far a picture leans, in degrees, more is clockwise: by its clearest
 * lines, level or upright. Null when none is long and clear enough.
 */
export function leanOf(picture: Gray): number | null {
  const turns = range(-REACH, REACH, STEP);
  const all = clearnessAt(smaller(picture, COARSE), 0, turns);
  const at = clearest(all);
  const rival = Math.max(
    ...all.map(({ sum }, k) =>
      Math.abs(turns[k] - turns[at]) > APART ? sum : 0,
    ),
  );
  if (all[at].longest < LONG || all[at].sum < CLEARER * rival) return null;
  let lean = turns[at];
  for (const { longSide, reach, step } of FINER) {
    const near = range(lean - reach, lean + reach, step);
    const finer = clearnessAt(smaller(picture, longSide), lean, near);
    lean = topOf(near, finer, clearest(finer));
  }
  return lean;
}
