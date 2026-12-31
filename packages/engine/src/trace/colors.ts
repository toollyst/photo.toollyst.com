import { LINEAR_OF_BYTE, oklabOf } from '../core/color/color-space';
import { tracePalette } from './palette';

/*
 * The flat colors of a picture, and how much of each pixel is which: a
 * pixel along an edge is part one color and part the other, and how much
 * says where the edge goes through it. Pure.
 */

export type Shares = {
  /** `r, g, b` of each color, 0–255, the one with the most pixels first. */
  colors: number[][];
  /** The color of each pixel; of one of two, the one there is less of it from `share` on. */
  label: Int16Array;
  /** The other color of an edge's pixel; -1: it is all one. */
  other: Int16Array;
  /** How much of the pixel is `other`, 0–1. */
  share: Float32Array;
  /** A JPEG's or a camera's unrest is in it: where a drawn edge goes is known less well. */
  rough: boolean;
};

/** Nothing there: a clear pixel. */
export const CLEAR = -1;

/** The most a flat pixel differs from those round it, in levels. */
const FLAT = 12;
/** Colors nearer than this (Oklab) are one. */
const SAME = 0.06;
/** But for one laid on evenly, as a JPEG's halo is not: most of it is the very color of all beside it. */
const SAME_EVEN = 0.02;
/** How far from an edge's pixel its two colors are looked for, in pixels. */
const ROUND = 2;

/** What is mixed with a pixel to calm it: those beside it, as near its color as this (levels). */
const CALM = 44;
/** What an edge changes from one pixel to the next, at least (levels); unrest changes less. */
const EDGE = 20;
/** Of a clean picture's pixels, few change a little, and fewer than are at its edges. */
const UNQUIET = 0.003;
const UNQUIET_FOR_EDGES = 0.8;

/**
 * A picture without the unrest a JPEG or a camera leaves round and between
 * its edges, the edges as sharp as they are: each pixel the mean of those
 * near it in place and color. A clean one is returned as it is, unless
 * `passes` says how often it is done.
 */
export function calmed(
  rgba: Uint8Array,
  width: number,
  height: number,
  passes = 0,
): Uint8Array {
  let unquiet = 0;
  let edges = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 1; x < width; x++) {
      const i = 4 * (y * width + x);
      if (!rgba[i + 3] || !rgba[i - 1]) continue;
      const d = Math.max(
        Math.abs(rgba[i] - rgba[i - 4]),
        Math.abs(rgba[i + 1] - rgba[i - 3]),
        Math.abs(rgba[i + 2] - rgba[i - 2]),
      );
      if (d > EDGE) edges++;
      else if (d > 1) unquiet++;
    }
  }
  if (
    !passes &&
    (unquiet < width * height * UNQUIET || unquiet < edges * UNQUIET_FOR_EDGES)
  ) {
    return rgba;
  }
  let from = rgba;
  const sums = new Int32Array(rgba.length);
  for (let pass = 0; pass < (passes || 2); pass++) {
    // Wider each time, by as few pixels: as smooth as all of those between.
    from = calmedOnce(from, width, height, pass % 3 === 2 ? 2 : 1, sums);
  }
  return from;
}

/**
 * One pass of `calmed`: the eight pixels `step` away round each, by how
 * near their colors are. Two are as near to each other, so each pair is
 * looked at once. `sums`: room for four numbers a pixel.
 */
function calmedOnce(
  from: Uint8Array,
  width: number,
  height: number,
  step: number,
  sums: Int32Array,
): Uint8Array {
  const to = new Uint8Array(from);
  sums.fill(0);
  const pair = (i: number, j: number) => {
    if (!from[j + 3]) return;
    const pr = from[i];
    const pg = from[i + 1];
    const pb = from[i + 2];
    const jr = from[j];
    const jg = from[j + 1];
    const jb = from[j + 2];
    const counts =
      CALM +
      1 -
      Math.max(Math.abs(jr - pr), Math.abs(jg - pg), Math.abs(jb - pb));
    if (counts <= 0) return;
    sums[i] += jr * counts;
    sums[i + 1] += jg * counts;
    sums[i + 2] += jb * counts;
    sums[i + 3] += counts;
    sums[j] += pr * counts;
    sums[j + 1] += pg * counts;
    sums[j + 2] += pb * counts;
    sums[j + 3] += counts;
  };
  const right = 4 * step;
  const below = right * width;
  // The pixel itself counts for twice.
  const own = 2 * (CALM + 1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      if (!from[i + 3]) continue;
      const more = x + step < width;
      if (more) pair(i, i + right);
      if (y + step < height) {
        pair(i, i + below);
        if (more) pair(i, i + below + right);
        if (x >= step) pair(i, i + below - right);
      }
      const whole = sums[i + 3] + own;
      to[i] = (sums[i] + from[i] * own) / whole + 0.5;
      to[i + 1] = (sums[i + 1] + from[i + 1] * own) / whole + 0.5;
      to[i + 2] = (sums[i + 2] + from[i + 2] * own) / whole + 0.5;
    }
  }
  return to;
}

const oklab = ([r, g, b]: readonly number[]) => {
  const out = [0, 0, 0];
  oklabOf(LINEAR_OF_BYTE[r], LINEAR_OF_BYTE[g], LINEAR_OF_BYTE[b], out);
  return out;
};
const apart = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Colors by the least difference of their levels. */
function nearestOf(colors: readonly number[][], rgba: Uint8Array, i: number) {
  let best = 0;
  let least = Infinity;
  for (let k = 0; k < colors.length; k++) {
    const c = colors[k];
    const d =
      (rgba[4 * i] - c[0]) ** 2 +
      (rgba[4 * i + 1] - c[1]) ** 2 +
      (rgba[4 * i + 2] - c[2]) ** 2;
    if (d < least) {
      least = d;
      best = k;
    }
  }
  return best;
}

const rgbOf = (hex: string) =>
  [1, 3, 5].map((k) => Number.parseInt(hex.slice(k, k + 2), 16));

/** How far a pixel's color is along the way from `p` to `q`, 0–1. */
function alongOf(rgba: Uint8Array, i: number, p: number[], q: number[]) {
  let along = 0;
  let whole = 0;
  for (let c = 0; c < 3; c++) {
    along += (rgba[4 * i + c] - p[c]) * (q[c] - p[c]);
    whole += (q[c] - p[c]) ** 2;
  }
  return whole ? Math.min(1, Math.max(0, along / whole)) : 0;
}

/**
 * A photograph as `most` colors, each pixel the one nearest it: nothing in
 * it is flat, and where one color passes into the next is where it is as
 * near to both.
 */
export function toneShares(
  given: Uint8Array,
  width: number,
  height: number,
  most: number,
): Shares {
  const n = width * height;
  const rgba = calmed(given, width, height, 4);
  const colors = tracePalette(rgba, Math.max(most, 1)).map(rgbOf);
  const label = new Int16Array(n).fill(CLEAR);
  const other = new Int16Array(n).fill(-1);
  const share = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (rgba[4 * i + 3]) label[i] = nearestOf(colors, rgba, i);
  }
  /** A pixel beside one of another color is part that, by how near it is to it. */
  const meets = (i: number, own: number, j: number) => {
    const to = label[j];
    if (to < 0 || to === own) return;
    const t = Math.min(0.5, alongOf(rgba, i, colors[own], colors[to]));
    if (other[i] < 0 || t > share[i]) {
      other[i] = to;
      share[i] = t;
    }
  };
  for (let i = 0; i < n; i++) {
    const own = label[i];
    if (own < 0) continue;
    const x = i % width;
    if (x) meets(i, own, i - 1);
    if (x < width - 1) meets(i, own, i + 1);
    if (i >= width) meets(i, own, i - width);
    if (i < n - width) meets(i, own, i + width);
  }
  // Not `rough`: its edges are where its tones pass a level, no drawn ones.
  return ordered({ colors, label, other, share, rough: false });
}

/** The shares with the color that has the most pixels first: it lies under the others. */
function ordered({ colors, label, other, share, rough }: Shares): Shares {
  const counts = colors.map(() => 0);
  for (const own of label) if (own >= 0) counts[own]++;
  const order = colors
    .map((_, k) => k)
    .filter((k) => counts[k])
    .sort((a, b) => counts[b] - counts[a]);
  const place = new Int16Array(colors.length).fill(-1);
  for (const [at, k] of order.entries()) place[k] = at;
  for (let i = 0; i < label.length; i++) {
    if (label[i] >= 0) label[i] = place[label[i]];
    if (other[i] >= 0) other[i] = place[other[i]];
    if (other[i] < 0) share[i] = 0;
  }
  return { colors: order.map((k) => colors[k]), label, other, share, rough };
}

/** The widest a part of the ink is taken to be, as a share of the picture's longer side: what is dark over more than that is the paper's shade. */
const PAPER = 1 / 6;
const INK = [[0, 0, 0]];

/**
 * A drawing's ink alone, in black: what is darker than the paper is there.
 * The paper's own light is taken out first, so a photographed page's shaded
 * corner is not ink.
 */
export function inkShares(
  given: Uint8Array,
  width: number,
  height: number,
): Shares {
  const n = width * height;
  const rgba = calmed(given, width, height);
  // The paper: the lightest there is round about, evened out.
  const side = Math.max(2, Math.ceil(Math.max(width, height) * PAPER * 0.25));
  const [cols, rows] = [Math.ceil(width / side), Math.ceil(height / side)];
  let paper = new Float32Array(cols * rows);
  const light = (i: number) =>
    rgba[4 * i + 3]
      ? 0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2]
      : 255;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Not the lightest pixel but one a tenth from it: a spark is no paper.
      const counts = new Uint32Array(256);
      let count = 0;
      for (let y = r * side; y < Math.min(height, (r + 1) * side); y++) {
        for (let x = c * side; x < Math.min(width, (c + 1) * side); x++) {
          counts[Math.round(light(y * width + x))]++;
          count++;
        }
      }
      let left = count * 0.1;
      let level = 255;
      while (level > 0 && left >= counts[level]) left -= counts[level--];
      paper[r * cols + c] = level;
    }
  }
  const spread = (by: (a: number, b: number) => number, mean = false) => {
    const out = new Float32Array(paper.length);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let value = paper[r * cols + c];
        let sum = 0;
        let count = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const [R, C] = [r + dr, c + dc];
            if (R < 0 || C < 0 || R >= rows || C >= cols) continue;
            const v = paper[R * cols + C];
            value = by(value, v);
            sum += v;
            count++;
          }
        }
        out[r * cols + c] = mean ? sum / count : value;
      }
    }
    paper = out;
  };
  spread(Math.max);
  spread(Math.max);
  spread(Math.max, true);
  const lit = new Float32Array(n);
  const counts = new Uint32Array(256);
  for (let y = 0; y < height; y++) {
    const fy = Math.min(rows - 1, Math.max(0, (y + 0.5) / side - 0.5));
    const r = Math.min(rows - 2 < 0 ? 0 : rows - 2, Math.floor(fy));
    const down = rows > 1 ? cols : 0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(cols - 1, Math.max(0, (x + 0.5) / side - 0.5));
      const c = Math.min(cols - 2 < 0 ? 0 : cols - 2, Math.floor(fx));
      const right = cols > 1 ? 1 : 0;
      const at = r * cols + c;
      const [u, v] = [fx - c, fy - r];
      const here =
        (paper[at] * (1 - u) + paper[at + right] * u) * (1 - v) +
        (paper[at + down] * (1 - u) + paper[at + down + right] * u) * v;
      const i = y * width + x;
      lit[i] = Math.min(1, light(i) / Math.max(1, here));
      counts[Math.round(lit[i] * 255)]++;
    }
  }
  const at = parted(counts) / 255;
  const label = new Int16Array(n).fill(CLEAR);
  const other = new Int16Array(n).fill(-1);
  const share = new Float32Array(n);
  // How dark ink is here: a half is where it parts from the paper.
  for (let i = 0; i < n; i++) {
    const ink = Math.min(1, Math.max(0, 0.5 + (at - lit[i]) / (2 * (1 - at))));
    if (ink >= 0.5) {
      label[i] = 0;
      if (ink < 1) {
        other[i] = CLEAR_OTHER;
        share[i] = 1 - ink;
      }
    } else if (ink > 0) {
      other[i] = 0;
      share[i] = ink;
    }
  }
  return { colors: INK, label, other, share, rough: rgba !== given };
}

/** The other of an edge between a color and nothing. */
export const CLEAR_OTHER = -2;

/** The level that parts dark from light best (Otsu's). */
function parted(counts: Uint32Array): number {
  let whole = 0;
  let sum = 0;
  for (let v = 0; v < 256; v++) {
    whole += counts[v];
    sum += v * counts[v];
  }
  let [dark, darkSum, best, at] = [0, 0, -1, 128];
  for (let v = 0; v < 255; v++) {
    dark += counts[v];
    darkSum += v * counts[v];
    const light = whole - dark;
    if (!dark || !light) continue;
    const gap = darkSum / dark - (sum - darkSum) / light;
    const value = dark * light * gap * gap;
    if (value > best) {
      best = value;
      at = v + 0.5;
    }
  }
  return Math.min(235, at);
}

/**
 * A picture's flat colors, `most` at the most, and each pixel's. `rgba`:
 * clear (alpha 0) or whole.
 */
export function sharesOf(
  given: Uint8Array,
  width: number,
  height: number,
  most: number,
): Shares {
  const n = width * height;
  const rgba = calmed(given, width, height);
  /** 1: like those round it. 2: a thin line's, or a dot's: they are all to one side of its color. */
  const kind = new Uint8Array(n);
  const differs = (i: number, j: number) =>
    Math.max(
      Math.abs(rgba[4 * i] - rgba[4 * j]),
      Math.abs(rgba[4 * i + 1] - rgba[4 * j + 1]),
      Math.abs(rgba[4 * i + 2] - rgba[4 * j + 2]),
      Math.abs(rgba[4 * i + 3] - rgba[4 * j + 3]),
    );
  /** Whether both of a pixel's neighbours differ from it the same way. */
  const stands = (i: number, a: number, b: number) => {
    let sum = 0;
    let one = 0;
    let two = 0;
    for (let c = 0; c < 3; c++) {
      const u = rgba[4 * a + c] - rgba[4 * i + c];
      const v = rgba[4 * b + c] - rgba[4 * i + c];
      sum += u * v;
      one += u * u;
      two += v * v;
    }
    return one > 900 && two > 900 && sum > 0.5 * Math.sqrt(one * two);
  };
  const flat = new Uint8Array(rgba);
  /** Of the flat ones, the very color of all beside them. */
  const even = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const [l, r] = [x ? i - 1 : i, x < width - 1 ? i + 1 : i];
      const [u, d] = [y ? i - width : i, y < height - 1 ? i + width : i];
      const off = Math.max(
        differs(i, l),
        differs(i, r),
        differs(i, u),
        differs(i, d),
      );
      if (off <= FLAT) {
        kind[i] = 1;
        if (!off) even[i] = 1;
      } else {
        flat[4 * i + 3] = 0;
        if (stands(i, l, r) || stands(i, u, d)) kind[i] = 2;
      }
    }
  }
  // Colors as they are where they are flat; with nothing flat, as they come.
  let found = tracePalette(flat, Math.max(most, 1));
  if (!found.length) found = tracePalette(rgba, Math.max(most, 1));
  const palette = found.map(rgbOf);
  const [flats, evens] = [palette.map(() => 0), palette.map(() => 0)];
  for (let i = 0; i < n; i++) {
    if (kind[i] !== 1 || !rgba[4 * i + 3]) continue;
    const k = nearestOf(palette, rgba, i);
    flats[k]++;
    evens[k] += even[i];
  }
  const colors: number[][] = [];
  const labs: number[][] = [];
  for (const [k, color] of palette.entries()) {
    const lab = oklab(color);
    const same = evens[k] > flats[k] / 2 ? SAME_EVEN : SAME;
    if (labs.some((each) => apart(each, lab) < same)) continue;
    colors.push(color);
    labs.push(lab);
  }

  const label = new Int16Array(n).fill(CLEAR);
  const other = new Int16Array(n).fill(-1);
  const share = new Float32Array(n);
  const known = new Uint8Array(n);
  const nearest = (i: number) => nearestOf(colors, rgba, i);
  for (let i = 0; i < n; i++) {
    if (!rgba[4 * i + 3]) known[i] = 1;
    else if (kind[i] === 1) {
      label[i] = nearest(i);
      known[i] = 1;
    }
  }

  /** How far off the way from color `a` to `b` a pixel's is, and how far along it. */
  const between = (i: number, a: number, b: number) => {
    const [p, q] = [colors[a], colors[b]];
    let along = 0;
    let whole = 0;
    for (let c = 0; c < 3; c++) {
      along += (rgba[4 * i + c] - p[c]) * (q[c] - p[c]);
      whole += (q[c] - p[c]) ** 2;
    }
    const t = whole ? Math.min(1, Math.max(0, along / whole)) : 0;
    let off = 0;
    for (let c = 0; c < 3; c++) {
      off += (rgba[4 * i + c] - p[c] - (q[c] - p[c]) * t) ** 2;
    }
    return { off, t };
  };
  /** The known colors round a pixel. */
  const round = (x: number, y: number, from: Uint8Array) => {
    const found: number[] = [];
    let clear = false;
    for (let dy = -ROUND; dy <= ROUND; dy++) {
      for (let dx = -ROUND; dx <= ROUND; dx++) {
        const [X, Y] = [x + dx, y + dy];
        if (X < 0 || Y < 0 || X >= width || Y >= height) continue;
        const j = Y * width + X;
        if (!from[j]) continue;
        if (label[j] === CLEAR) clear = true;
        else if (!found.includes(label[j])) found.push(label[j]);
      }
    }
    return { found, clear };
  };

  // Thin lines and dots: what they are drawn on is round them, and their own
  // color, faint as it is there, the one it goes towards.
  const sure = known.slice();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (known[i] || kind[i] !== 2) continue;
      const { found } = round(x, y, sure);
      let best = { score: Infinity, on: -1, of: -1, t: 0 };
      for (const on of found) {
        for (let of = 0; of < colors.length; of++) {
          if (of === on) continue;
          const { off, t } = between(i, on, of);
          // Of two as near, the one it is more of.
          const score = off + 400 * (1 - t);
          if (score < best.score) best = { score, on, of, t };
        }
      }
      if (best.of < 0) continue;
      if (best.t >= 0.5) {
        label[i] = best.of;
        known[i] = 1;
      } else {
        label[i] = best.on;
        other[i] = best.of;
        share[i] = best.t;
      }
    }
  }

  // The rest are edges': of the two colors round them that they lie between.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (known[i] || other[i] >= 0) continue;
      const { found } = round(x, y, known);
      if (found.length < 2) {
        label[i] = found[0] ?? nearest(i);
        continue;
      }
      let best = { off: Infinity, a: found[0], b: found[1], t: 0 };
      for (let p = 0; p < found.length; p++) {
        for (let q = p + 1; q < found.length; q++) {
          const { off, t } = between(i, found[p], found[q]);
          if (off < best.off) best = { off, a: found[p], b: found[q], t };
        }
      }
      const less = best.t < 0.5;
      label[i] = less ? best.a : best.b;
      other[i] = less ? best.b : best.a;
      share[i] = less ? best.t : 1 - best.t;
    }
  }

  return ordered({ colors, label, other, share, rough: rgba !== given });
}
