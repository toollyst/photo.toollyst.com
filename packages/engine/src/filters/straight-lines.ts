/*
 * The straight lines of a picture, long enough for an eye to go by: what a
 * photo is made level by, and the walls a building is stood up by. A Hough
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

/** A line on a picture, from its top to its bottom, 0–1 of it. */
export type Segment = readonly [x1: number, y1: number, x2: number, y2: number];

/** What walls are looked for on: fine enough for a gutter, a moment's work. */
const WALLS = 1024;
/** A wall's line, as a share of the picture's height. */
const TALL = 0.25;
/** More lines than a street has: a limit that is reached leaves out the walls of one side. */
const MOST = 96;
/** Turns apart, in degrees. */
const WALL_STEP = 0.25;
/** An edge this near a line (px) is on it. */
const ON = 1.5;
/** How much of a line's way must be edge. */
const DRAWN = 0.55;

/**
 * The long lines of a picture that run up and down, longest first: walls,
 * windows, posts. Found one by one, each letting go of the edges it is
 * made of, so a thick edge is one line.
 */
export function uprightLines(whole: Gray): Segment[] {
  const picture = smaller(whole, WALLS);
  const { width, height } = picture;
  const turns = range(-REACH, REACH, WALL_STEP);
  const edges = edgesOf(picture, 'upright', 0, REACH + NEAR);
  const across = roomFor(picture).length;
  const half = across >> 1;
  const votes = new Int32Array(turns.length * across);
  const cos = turns.map((turn) => Math.cos((turn * Math.PI) / 180));
  const sin = turns.map((turn) => Math.sin((turn * Math.PI) / 180));
  const vote = (i: number, by: number) => {
    const from = Math.max(
      0,
      Math.ceil((edges.turn[i] - NEAR + REACH) / WALL_STEP),
    );
    const to = Math.min(
      turns.length - 1,
      Math.floor((edges.turn[i] + NEAR + REACH) / WALL_STEP),
    );
    for (let k = from; k <= to; k++) {
      const at = edges.x[i] * cos[k] + edges.y[i] * sin[k];
      votes[k * across + Math.round(at + half)] += by;
    }
  };
  for (let i = 0; i < edges.count; i++) vote(i, 1);
  const left = new Set(Array.from({ length: edges.count }, (_, i) => i));
  const found: { line: Segment; length: number }[] = [];
  // Each round lets go of a line's edges, so there is an end to them.
  for (let round = 0; round < 4 * MOST && found.length < MOST; round++) {
    let best = 0;
    for (let at = 1; at < votes.length; at++) {
      if (votes[at] > votes[best]) best = at;
    }
    if (votes[best] < TALL * height * DRAWN) break;
    const k = Math.floor(best / across);
    const from = (best % across) - half;
    const mine: number[] = [];
    for (const i of left) {
      const off = edges.x[i] * cos[k] + edges.y[i] * sin[k] - from;
      if (Math.abs(off) <= ON && Math.abs(edges.turn[i] - turns[k]) <= NEAR) {
        mine.push(i);
      }
    }
    for (const i of mine) {
      vote(i, -1);
      left.delete(i);
    }
    const line = lineThrough(edges, mine, height);
    if (line && line.length >= TALL * height) {
      const { x1, y1, x2, y2, length } = line;
      found.push({
        length,
        line: [
          x1 / width + 0.5,
          y1 / height + 0.5,
          x2 / width + 0.5,
          y2 / height + 0.5,
        ],
      });
    }
    if (!mine.length) votes[best] = 0;
  }
  return found.sort((a, b) => b.length - a.length).map(({ line }) => line);
}

/**
 * The line edges are on, by least squares, as far up and down as they are
 * close together; null when there is no such stretch. `mine` leans little,
 * so it is x by y.
 */
function lineThrough(edges: Edges, mine: readonly number[], height: number) {
  if (mine.length < 2) return null;
  const rows = [...mine].sort((a, b) => edges.y[a] - edges.y[b]);
  // The longest run of them with no gap larger than a tenth of the picture.
  let start = 0;
  let [from, to] = [0, 0];
  for (let i = 1; i <= rows.length; i++) {
    const gap =
      i === rows.length ||
      edges.y[rows[i]] - edges.y[rows[i - 1]] > height / 10;
    if (!gap) continue;
    if (
      edges.y[rows[i - 1]] - edges.y[rows[start]] >
      edges.y[rows[to]] - edges.y[rows[from]]
    ) {
      [from, to] = [start, i - 1];
    }
    start = i;
  }
  const run = rows.slice(from, to + 1);
  const length = edges.y[rows[to]] - edges.y[rows[from]];
  if (length <= 0 || run.length < DRAWN * length) return null;
  const mean = (of: Float32Array) =>
    run.reduce((sum, i) => sum + of[i], 0) / run.length;
  const [mx, my] = [mean(edges.x), mean(edges.y)];
  let [xy, yy] = [0, 0];
  for (const i of run) {
    xy += (edges.x[i] - mx) * (edges.y[i] - my);
    yy += (edges.y[i] - my) ** 2;
  }
  const lean = yy ? xy / yy : 0;
  const [y1, y2] = [edges.y[rows[from]], edges.y[rows[to]]];
  return {
    x1: mx + lean * (y1 - my),
    y1,
    x2: mx + lean * (y2 - my),
    y2,
    length,
  };
}
