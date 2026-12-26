import type { Gray } from './straight-lines';

/*
 * The turn and the keystones that straighten a photo, by how its edges
 * gather: on a picture turned and freed of its keystone, what was built
 * upright puts its edge pixels in few columns, and what lies level in few
 * rows. The perspective that gathers most is the answer. It is the count of
 * a skewed page's rows turn by turn (expired US5001766A), with the turn
 * growing along the picture as a keystone makes it. Only edge pixels are
 * counted, each by its place and the way its own edge runs: no line, no
 * point where lines meet and nothing of the camera is looked for, and none
 * should be put in here (docs/build/items/S-27.md, the patents). Pure.
 */

const DEG = Math.PI / 180;
/** The long side edges are counted on, and that the answer is made finer on. */
const COARSE = 1024;
const FINE = 2048;
/** An edge pixel this strong counts (0–255 across it): below it are the grain, and brick. */
const EDGE = 8;
/** An edge runs as its pixels do so many rows up and down of it, at `COARSE`. */
const ALONG = 5;
/** What is built upright leans no more than this in a photo, as a slope. */
const REACH = 0.6;
/** Leans are counted this far apart, as slopes: a tenth of a degree. */
const STEP = 0.0018;
/** An edge counts for a column this near the way it runs, in degrees. */
const NEAR = 4;
/** A column counts for what it has more than those so many beside it. */
const BESIDE = 8;
/** The parts of the picture across it, that are to gather together. */
const PARTS = 4;
/** So little a part gathers that has nothing in it. */
const NOTHING = 1e-6;
/** Rows, and one less columns, taken as one where all leans are looked over. */
const POOL = 5;
/** Leans are told this near, as slopes. */
const FINEST = 0.0002;
/** How many tenths of a degree, two at a time, the finer answer may be off the first. */
const CLOSE = 5;
/** Fans looked at for what lies level, each way, in hundredths; turns, in half degrees. */
const FANS = 130;
const TURNS = 12;
/** So many of them are looked at first: as far as `FACING`, and one more. */
const FEW = 3;
/** Where a lean is told left and right of the middle, in half diagonals. */
const ASIDE = 0.4;

/** The edge pixels of a picture that run up and down, from its middle. */
type Edges = {
  x: Float32Array;
  y: Float32Array;
  /** The way each runs: how far across a step down takes it. */
  slope: Float32Array;
  count: number;
  width: number;
  height: number;
  /** Half the diagonal, in pixels. */
  radius: number;
};

/** A picture about `long` on its long side; a pixel any of which is clear (NaN) is. */
function smaller(whole: Gray, long: number): Gray {
  const { width: w, height: h, data } = whole;
  const by = Math.max(1, Math.round(Math.max(w, h) / long));
  if (by === 1) return whole;
  const width = Math.floor(w / by);
  const height = Math.floor(h / by);
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let v = 0; v < by; v++) {
        const row = (y * by + v) * w + x * by;
        for (let u = 0; u < by; u++) sum += data[row + u];
      }
      out[y * width + x] = sum / (by * by);
    }
  }
  return { width, height, data: out };
}

/** A picture with its rows for columns: what lies level in it stands upright. */
export function onSide({ width, height, data }: Gray): Gray {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) out[x * height + y] = data[y * width + x];
  }
  return { width: height, height: width, data: out };
}

/**
 * The pixels of upright edges, one a row for each edge: where it is
 * steepest, finer than a pixel, and the way it runs as its neighbors up and
 * down it say. Read off three pixels alone, an edge that leans would be told
 * worse than one that stands, and the picture as it is would win.
 */
function edgesOf({ width, height, data }: Gray): Edges {
  const across = new Float32Array(width * height);
  const down = new Float32Array(width * height);
  const steep = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const nw = data[i - width - 1];
      const ne = data[i - width + 1];
      const sw = data[i + width - 1];
      const se = data[i + width + 1];
      const gx = (ne + 2 * data[i + 1] + se - nw - 2 * data[i - 1] - sw) / 8;
      const gy =
        (sw + 2 * data[i + width] + se - nw - 2 * data[i - width] - ne) / 8;
      steep[i] = Math.sqrt(gx * gx + gy * gy);
      // A clear pixel's say nothing of the way an edge runs.
      if (steep[i] >= 0) {
        across[i] = gx;
        down[i] = gy;
      }
    }
  }
  const most = Math.ceil((width * height) / 2);
  const xs = new Float32Array(most);
  const ys = new Float32Array(most);
  const slope = new Float32Array(most);
  let count = 0;
  // Column by column, over the rows `ALONG` up and down of the row it is at.
  const square = new Float64Array(width);
  const both = new Float64Array(width);
  const take = (row: number, sign: number) => {
    if (row < 0 || row >= height) return;
    for (let i = row * width, x = 0; x < width; x++, i++) {
      square[x] += sign * across[i] * across[i];
      both[x] += sign * across[i] * down[i];
    }
  };
  for (let row = 0; row < ALONG; row++) take(row, 1);
  for (let row = 0; row < height; row++) {
    take(row + ALONG, 1);
    take(row - ALONG - 1, -1);
    for (let col = 2; col < width - 2; col++) {
      const i = row * width + col;
      const here = steep[i];
      if (!(here > EDGE)) continue;
      const left = steep[i - 1];
      const right = steep[i + 1];
      // The steepest of its row.
      if (!(here >= left && here > right)) continue;
      // Mostly level here: no upright edge, whatever is above and below it.
      if (Math.abs(down[i]) > 2 * Math.abs(across[i])) continue;
      const runs =
        -(both[col - 1] + both[col] + both[col + 1]) /
        (square[col - 1] + square[col] + square[col + 1]);
      if (!(Math.abs(runs) < REACH)) continue;
      const bend = left - 2 * here + right;
      const off = bend ? (0.5 * (left - right)) / bend : 0;
      xs[count] = col + Math.max(-0.5, Math.min(0.5, off)) + 0.5 - width / 2;
      ys[count] = row + 0.5 - height / 2;
      slope[count] = runs;
      count++;
    }
  }
  return {
    x: xs.subarray(0, count),
    y: ys.subarray(0, count),
    slope: slope.subarray(0, count),
    count,
    width,
    height,
    radius: Math.hypot(width, height) / 2,
  };
}

/**
 * How the upright lines of a perspective lean, told by two numbers: one
 * that crosses the middle row at `u` (half diagonals) has the slope
 * `lean − fan · u`. Straightened by a turn `t` and keystones `kv` and `kh`
 * (lens.ts), those are tan t and kv + kh · tan t.
 */
type Way = { lean: number; fan: number };

/** What gathers in each column (where it crosses the middle row), lean by lean. */
type Counts = {
  /** Rows are leans, from `first` on, `step` apart (from those of `way`); columns pixels. */
  worth: Float32Array;
  rows: number;
  cols: number;
  /** How far the next lean, and the next column, is in `worth`. */
  down: number;
  over: number;
  first: number;
  step: number;
  /** Pixels a column, and the column of the picture's middle. */
  wide: number;
  middle: number;
  edges: Edges;
  way: Way;
};

const UPRIGHT: Way = { lean: 0, fan: 0 };

/**
 * Counts the edge pixels in every column, for leans within `reach` of those
 * of `way`, each pixel more the nearer the lean is to the way its own edge
 * runs; and what each count is worth: what it has more than the columns
 * beside it, and far more when it is much.
 */
function counted(
  edges: Edges,
  way: Way,
  reach: number,
  step: number,
  only?: (x: number, y: number) => boolean,
): Counts {
  const { x, y, slope, count, width, height, radius } = edges;
  const rows = 2 * Math.ceil(reach / step) + 1;
  const first = (-(rows - 1) / 2) * step;
  const margin = Math.round(width / 4);
  const cols = width + 2 * margin;
  const middle = cols / 2;
  // Lean by lean along each column: an edge moves little from one to the next.
  const seen = new Float32Array(rows * cols);
  const near = NEAR * DEG;
  const fan = way.fan / radius;
  for (let i = 0; i < count; i++) {
    if (only && !only(x[i], y[i])) continue;
    // Where it crosses the middle row when it leans as `way` does, and how
    // that moves with a lean more.
    const about = 1 / (1 - fan * y[i]);
    const runs = slope[i];
    const at = (x[i] - way.lean * y[i]) * about;
    const by = -y[i] * about;
    const own = runs - (way.lean - fan * at);
    const wide = near * (1 + runs * runs);
    const from = Math.max(0, Math.ceil((own - wide - first) / step));
    const to = Math.min(rows - 1, Math.floor((own + wide - first) / step));
    const lean = first + from * step;
    let u = at + by * lean + middle - 0.5;
    let off = (lean - own) / wide;
    for (let row = from; row <= to; row++, u += by * step, off += step / wide) {
      if (u < 0 || u >= cols - 1) continue;
      const col = u | 0;
      const weight = off < 0 ? 1 + off : 1 - off;
      const part = u - col;
      const cell = col * rows + row;
      seen[cell] += weight * (1 - part);
      seen[cell + rows] += weight * part;
    }
  }
  const worth = new Float32Array(rows * cols);
  // What the columns `BESIDE` each way and the one between them have, lean by lean.
  const sums = new Float64Array(rows);
  const take = (col: number, sign: number) => {
    if (col < 0 || col >= cols) return;
    const at = col * rows;
    for (let row = 0; row < rows; row++) sums[row] += sign * seen[at + row];
  };
  for (let col = 0; col < BESIDE; col++) take(col, 1);
  const each = 1 / (2 * BESIDE);
  for (let col = 0; col < cols; col++) {
    take(col + BESIDE, 1);
    take(col - BESIDE - 1, -1);
    const at = col * rows;
    for (let row = 0; row < rows; row++) {
      const own = seen[at + row];
      const more = (own - (sums[row] - own) * each) / height;
      worth[at + row] = more > 0 ? more * more * more : 0;
    }
  }
  return {
    worth: softened(worth, rows, (0.1 * DEG) / step),
    rows,
    cols,
    down: 1,
    over: rows,
    first,
    step,
    wide: 1,
    middle,
    edges,
    way,
  };
}

/** Each lean of a column with those next to it, `sigma` leans about it. */
function softened(
  worth: Float32Array,
  rows: number,
  sigma: number,
  first = 0,
  every = 1,
): Float32Array {
  const reach = Math.ceil(2.5 * sigma);
  const weights = Float64Array.from({ length: 2 * reach + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)),
  );
  const whole = weights.reduce((sum, w) => sum + w, 0);
  const cols = worth.length / rows;
  const out = new Float32Array(cols * Math.ceil((rows - first) / every));
  for (let col = 0, to = 0; col < cols; col++) {
    const at = col * rows;
    for (let row = first; row < rows; row += every, to++) {
      const from = Math.max(-reach, -row);
      const end = Math.min(reach, rows - 1 - row);
      let sum = 0;
      for (let k = from; k <= end; k++) {
        sum += weights[k + reach] * worth[at + row + k];
      }
      out[to] = sum / whole;
    }
  }
  return out;
}

/** The same counts, coarser: `lean` leans and `col` columns in one. */
function pooled(counts: Counts, lean: number, col: number): Counts {
  const { worth, rows, cols, first, step, middle } = counts;
  const from = ((rows - 1) / 2) % lean;
  const soft = softened(worth, rows, lean / 2, from, lean);
  const fewer = soft.length / cols;
  const narrow = Math.ceil(cols / col);
  // Column by column along each lean: it is read across.
  const out = new Float32Array(fewer * narrow);
  for (let c = 0; c < cols; c++) {
    const to = Math.floor(c / col);
    for (let row = 0; row < fewer; row++) {
      out[row * narrow + to] += soft[c * fewer + row];
    }
  }
  return {
    ...counts,
    worth: out,
    rows: fewer,
    cols: narrow,
    down: narrow,
    over: 1,
    first: first + from * step,
    step: step * lean,
    wide: col,
    middle: middle / col,
  };
}

/** What gathers in each part of the picture across it, for a way to lean. */
function partsOf(counts: Counts, { lean, fan }: Way, out: Float64Array) {
  const { worth, rows, cols, down, over, first, step, wide, middle } = counts;
  const { edges, way } = counts;
  const by = (-(fan - way.fan) * wide) / edges.radius / step;
  let row = (lean - way.lean - first) / step + by * (0.5 - middle);
  const part = edges.width / out.length / wide;
  const start = middle - edges.width / 2 / wide;
  out.fill(0);
  for (let c = 0; c < cols; c++, row += by) {
    const low = Math.floor(row);
    if (low < 0 || low >= rows - 1) continue;
    const at = low * down + c * over;
    const more = row - low;
    const value = worth[at] * (1 - more) + worth[at + down] * more;
    if (!value) continue;
    const k = Math.floor((c + 0.5 - start) / part);
    out[k < 0 ? 0 : k >= out.length ? out.length - 1 : k] += value;
  }
  return out;
}

/** All parts together: none can make up for one that gathers nothing. */
function together(parts: Float64Array): number {
  let product = 1;
  for (const part of parts) product *= part + NOTHING;
  return product ** (1 / parts.length);
}

/** A way to lean by how it does at `ASIDE` left and right of the middle, as slopes. */
const wayBy = (left: number, right: number): Way => ({
  lean: (left + right) / 2,
  fan: (left - right) / (2 * ASIDE),
});

type Top = { worth: number; left: number; right: number };

/** Climbs from (left, right) to the top nearest it. */
function climbed(
  worthAt: (left: number, right: number) => number,
  left: number,
  right: number,
  step: number,
  finest: number,
): Top {
  let top = { worth: worthAt(left, right), left, right };
  for (let by = step; by > finest; by /= 2) {
    for (let again = true, rounds = 0; again && rounds < 12; rounds++) {
      again = false;
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          if (!i && !j) continue;
          const [l, r] = [top.left + i * by, top.right + j * by];
          const worth = worthAt(l, r);
          if (worth > top.worth) {
            top = { worth, left: l, right: r };
            again = true;
          }
        }
      }
    }
  }
  return top;
}

/** What tops are looked for by, and how many of them. */
type Wanted = { worthOf: (parts: Float64Array) => number; most: number };

/**
 * The highest tops over every pair of leans, each apart from the others, and
 * their worth, for each of what is `wanted`.
 */
function topsOf(counts: Counts, wanted: readonly Wanted[]): Top[][] {
  const soft = pooled(counts, POOL, POOL - 1);
  const parts = new Float64Array(PARTS);
  const step = POOL * STEP;
  const reach = Math.round((REACH * 0.9) / step);
  const across = 2 * reach + 1;
  const worths = wanted.map(() => new Float64Array(across * across));
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < across; j++) {
      partsOf(soft, wayBy((i - reach) * step, (j - reach) * step), parts);
      for (let k = 0; k < wanted.length; k++) {
        worths[k][i * across + j] = wanted[k].worthOf(parts);
      }
    }
  }
  return wanted.map(({ worthOf, most }, k) => {
    const from: Top[] = [];
    const tops: Top[] = [];
    const taken = (l: number, r: number) =>
      [...from, ...tops].some(
        ({ left, right }) => Math.hypot(left - l, right - r) < 2 * step,
      );
    const worthAt = (left: number, right: number) =>
      worthOf(partsOf(counts, wayBy(left, right), parts));
    while (tops.length < most) {
      let at = -1;
      for (let c = 0; c < worths[k].length; c++) {
        if (at >= 0 && worths[k][c] <= worths[k][at]) continue;
        const left = (Math.floor(c / across) - reach) * step;
        if (!taken(left, ((c % across) - reach) * step)) at = c;
      }
      if (at < 0) break;
      const left = (Math.floor(at / across) - reach) * step;
      const right = ((at % across) - reach) * step;
      from.push({ worth: worths[k][at], left, right });
      tops.push(climbed(worthAt, left, right, step / 2, FINEST));
    }
    return tops.sort((a, b) => b.worth - a.worth);
  });
}

/** The turn (radians) and keystones of lens.ts that straighten a picture. */
export type Straightening = { turn: number; kv: number; kh: number };

/** What straightens a picture, or why nothing is said to. */
export type Gathered =
  | {
      /** By a turn and the vertical keystone alone. */
      upright: Straightening;
      /** With what lies level level as well; null when nothing says how. */
      full: Straightening | null;
    }
  | {
      why: /** Too little gathers, or hardly more than in the picture as it is. */
        | 'none'
        /** Its left and its right gather by a perspective each. */
        | 'apart';
    };

/*
 * How sure it is before it says anything. Chosen on the photos picked to
 * choose by and a hundred more (docs/build/items/S-27.md): what is built
 * gathers by one perspective far more than by any other, and by the same one
 * left and right; leaves, waves and flowers gather a little by many.
 */

/** All parts of a picture together gather at least this. */
const ENOUGH = 2.2e-4;
/** A perspective this far off (a slope) that gathers this share as much: neither is the answer. */
const OFF = 1.5 * DEG;
const ALIKE = 0.8;
/** A half that gathers less than this share of what it could by its own may be lost to the other: */
const OWN = 0.6;
/** it is when how far off (a slope) its own answer is, times the share it loses, is over this. */
const LOST = 2.2 * DEG;
/** The two ends of a half, from the middle of the picture, in half diagonals. */
const HALF = [0.15, 0.65];
/** Halves that gather so much each are walls, not leaves. */
const WALLS = 5e-3;
/** The picture as it is gathers nearly as much: it stands. */
const STANDS = 0.8;
/** It gathers not much less, and neither is much: who knows. */
const HARDLY = 0.4;
const CLEAR = 3e-3;
/** What lies level gathers at least this, by thirds of the picture across it, and each of them this. */
const LEVEL = 1e-3;
const SOME = 5e-4;
/** A third that gathers less than this share of what it could by its own isn't laid level by it. */
const THIRD = 0.4;
/** What lies level leans, as a slope, no more than this against the uprights. */
const FACING = 1 * DEG;
/** Turned by less than this (a slope) a line can't be told from one that isn't. */
const TOLD = 0.15 * DEG;

const leftOf = (parts: Float64Array) => parts[0] + parts[1];
const rightOf = (parts: Float64Array) => parts[2] + parts[3];

/** Whether a half, the left (`side` −1) or the right, is straightened quite otherwise by its own answer than by all of the picture's, that gathers `worth` there. */
function lostIn(side: number, worth: number, own: Top, all: Top): boolean {
  const kept = worth / own.worth;
  if (!(kept < OWN)) return false;
  const [a, b] = [wayBy(own.left, own.right), wayBy(all.left, all.right)];
  const off = HALF.map((at) =>
    Math.abs(a.lean - b.lean - (a.fan - b.fan) * at * side),
  );
  return Math.max(...off) * (1 - kept) > LOST;
}

/** How the uprights of a picture lean, or why that isn't told; `straight` when they don't. */
function uprightWay(
  gray: Gray,
): Top | 'straight' | Extract<Gathered, { why: unknown }>['why'] {
  const counts = counted(edgesOf(smaller(gray, COARSE)), UPRIGHT, REACH, STEP);
  const [tops, [left], [right]] = topsOf(counts, [
    { worthOf: together, most: 6 },
    { worthOf: leftOf, most: 2 },
    { worthOf: rightOf, most: 2 },
  ]);
  const [top] = tops;
  const parts = new Float64Array(PARTS);
  const next = tops.find(
    (other) => Math.hypot(other.left - top.left, other.right - top.right) > OFF,
  );
  partsOf(counts, wayBy(top.left, top.right), parts);
  const lost =
    lostIn(-1, leftOf(parts), left, top) ||
    lostIn(1, rightOf(parts), right, top);
  if (lost && left.worth >= WALLS && right.worth >= WALLS) return 'apart';
  // Not `<`: nothing at all may be NaN.
  if (lost || !(top.worth >= ENOUGH)) return 'none';
  if (next && next.worth > ALIKE * top.worth) return 'none';
  partsOf(counts, UPRIGHT, parts);
  const asIs = together(parts) / top.worth;
  if (asIs >= STANDS) {
    const both =
      leftOf(parts) >= OWN * left.worth && rightOf(parts) >= OWN * right.worth;
    return both ? 'straight' : 'none';
  }
  return asIs >= HARDLY && top.worth < CLEAR ? 'none' : top;
}

/** The same perspective, told nearer on more of the picture's pixels. */
function finer(gray: Gray, { left, right }: Top): Way {
  const step = STEP / 2;
  const about = wayBy(left, right);
  const counts = counted(
    edgesOf(smaller(gray, FINE)),
    about,
    2 * CLOSE * STEP + 3 * CLOSE * step,
    step,
  );
  const parts = new Float64Array(PARTS);
  const worthAt = (l: number, r: number) =>
    together(partsOf(counts, wayBy(l, r), parts));
  let top: Top = { worth: -1, left, right };
  for (let i = -CLOSE; i <= CLOSE; i++) {
    for (let j = -CLOSE; j <= CLOSE; j++) {
      const [l, r] = [left + 2 * i * STEP, right + 2 * j * STEP];
      const worth = worthAt(l, r);
      if (worth > top.worth) top = { worth, left: l, right: r };
    }
  }
  const best = climbed(worthAt, top.left, top.right, STEP, FINEST / 2);
  return wayBy(best.left, best.right);
}

/**
 * How what lies level leans, seen on its side: by the turn and the fan its
 * thirds, left to right, gather by together. Null unless they do as a wall
 * does that faces the camera: much, no third far below what it could by its
 * own, and by about the turn the uprights (`way`) are turned by. A wall that
 * goes away sideways, taken looking up or down, asks for another turn than
 * its uprights do; the three numbers there are can't lay it level.
 */
function levelWay(gray: Gray, way: Way): Way | null {
  const edges = edgesOf(onSide(smaller(gray, COARSE)));
  // On its side the turn is the other way.
  const lean = -way.lean;
  const thirds = [-1, 0, 1].map((third) =>
    counted(
      edges,
      UPRIGHT,
      REACH,
      STEP,
      // What is across the picture is down it on its side.
      (_, y) => Math.sign(Math.trunc((y * 6) / edges.height)) === third,
    ),
  );
  const parts = new Float64Array(1);
  const each = new Float64Array(thirds.length);
  const eachOf = (counts: readonly Counts[], by: Way) => {
    for (let k = 0; k < counts.length; k++) {
      each[k] = partsOf(counts[k], by, parts)[0];
    }
    return each;
  };
  const soft = thirds.map((counts) => pooled(counts, POOL, POOL - 1));
  /** The most they gather together, and each by its own, by turns so far off the uprights'. */
  const looked = (turns: number) => {
    const own = new Float64Array(thirds.length);
    let top = { worth: -1, lean, fan: 0 };
    for (let turn = -turns; turn <= turns; turn++) {
      for (let k = -FANS; k <= FANS; k++) {
        const by = { lean: lean + turn * POOL * STEP, fan: k / 100 };
        const worth = together(eachOf(soft, by));
        for (let i = 0; i < own.length; i++) own[i] = Math.max(own[i], each[i]);
        if (worth > top.worth) top = { worth, ...by };
      }
    }
    return { top, own };
  };
  // Mostly little does near them, and the rest needn't be looked at.
  if (!(looked(FEW).top.worth >= LEVEL)) return null;
  const { top, own } = looked(TURNS);
  const least = own.map((most) => Math.max(SOME, THIRD * most));
  if (eachOf(soft, top).some((worth, k) => worth < least[k])) return null;
  const worthAt = (left: number, right: number) =>
    together(eachOf(thirds, wayBy(left, right)));
  const best = climbed(
    worthAt,
    top.lean + ASIDE * top.fan,
    top.lean - ASIDE * top.fan,
    (POOL * STEP) / 2,
    FINEST,
  );
  const found = wayBy(best.left, best.right);
  return Math.abs(found.lean - lean) <= FACING ? found : null;
}

/** What straightens a picture: by its uprights, and with `level` by what lies level as well. */
export function gather(gray: Gray, level: boolean): Gathered {
  const top = uprightWay(gray);
  if (top === 'none' || top === 'apart') return { why: top };
  const way = top === 'straight' ? UPRIGHT : finer(gray, top);
  const { lean, fan } = way;
  const upright = { turn: Math.atan(lean), kv: fan, kh: 0 };
  const lies = level ? levelWay(gray, way) : null;
  if (!lies) return { upright, full: null };
  // On its side a way to lean is −tan t and kh − kv · tan t. Where the two
  // don't ask for quite one turn, each is left half of what is between them.
  const t = (lean - lies.lean) / 2;
  const kh = (lies.fan + t * fan) / (1 + t * t);
  // It would turn no line as much as it may be wrong by.
  const { width, height } = gray;
  if (Math.abs(kh) * height < TOLD * Math.hypot(width, height)) {
    return { upright, full: upright };
  }
  return { upright, full: { turn: Math.atan(t), kv: fan - kh * t, kh } };
}

/** How much the uprights of a picture gather when it is straightened so: what the answer is told by. */
export function gathering(
  gray: Gray,
  { turn, kv }: { turn: number; kv: number },
): number {
  const counts = counted(edgesOf(smaller(gray, COARSE)), UPRIGHT, REACH, STEP);
  const way = { lean: Math.tan(turn), fan: kv };
  return together(partsOf(counts, way, new Float64Array(PARTS)));
}
