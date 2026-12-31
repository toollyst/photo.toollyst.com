/*
 * Out of focus through a lens's aperture: Photoshop's Lens Blur iris (its
 * blades, how curved they are, how it is turned) and Lightroom's bokeh
 * (plain, bubble, ring, cat's eye). The iris is a convex shape of even
 * weight, so each of its rows is one span: with a row of running sums any
 * span's sum is two reads, and a pixel costs two reads a row, not one a
 * tap. Bubble and ring are the shape less a smaller one (a bright rim, a
 * hollow middle); cat's eye cuts the shape with a circle moved out from
 * the middle of the picture, more the farther out, as a lens's barrel
 * does. A wide blur works on a copy shrunk until the iris is at most
 * `MAX_RADIUS` pixels round, grown back after: out of focus, nothing
 * finer than that is left to lose. Pure, on premultiplied
 * float planes.
 */

import type { Planes } from './planes';

/** How the light is spread inside the iris. */
export const BOKEH_STYLES = ['plain', 'bubble', 'ring', 'cat-eye'] as const;
export type BokehStyle = (typeof BOKEH_STYLES)[number];

export type Iris = {
  /** Its blades: 0 a circle, else 3–8 straight sides. */
  blades: number;
  /** 0–100: how far the blades bow out toward a circle. */
  curvature: number;
  /** Degrees it is turned. */
  rotation: number;
  bokeh: BokehStyle;
};

/** Photoshop's Lens Blur as it opens: a hexagon. */
export const SIX_BLADES: Iris = {
  blades: 6,
  curvature: 0,
  rotation: 0,
  bokeh: 'plain',
};

/** The widest the iris is worked out at, in pixels round. */
const MAX_RADIUS = 8;

/** Points round the iris's edge, to find its rows. */
const EDGE_POINTS = 360;

/** The parts of each bokeh: shapes scaled, weighted; the rest is the shape. */
const PARTS: Record<BokehStyle, { scale: number; weight: number }[]> = {
  plain: [{ scale: 1, weight: 1 }],
  // A bright rim round a dimmer middle.
  bubble: [
    { scale: 1, weight: 1 },
    { scale: 0.8, weight: -0.55 },
  ],
  // Almost hollow: a mirror lens's ring.
  ring: [
    { scale: 1, weight: 1 },
    { scale: 0.6, weight: -0.9 },
  ],
  'cat-eye': [{ scale: 1, weight: 1 }],
};

/** How far the cat's eye cut moves at a corner, of the iris's radius. */
const CAT_EYE = 1.2;

/** The iris's edge at `theta` (radians), 1 at a corner. */
export function irisEdge(iris: Iris, theta: number): number {
  const n = Math.round(iris.blades);
  if (n < 3) return 1;
  const side = (2 * Math.PI) / n;
  const turned = theta - (iris.rotation * Math.PI) / 180;
  const a = ((turned % side) + side) % side;
  const straight = Math.cos(Math.PI / n) / Math.cos(a - Math.PI / n);
  const c = Math.min(1, Math.max(0, iris.curvature / 100));
  return straight * (1 - c) + c;
}

/** One row of a shape: from `a` to `b` pixels across, `dy` down. */
type Span = { dy: number; a: number; b: number };

/**
 * The rows of the iris `radius` pixels round, scaled by `scale`, turned
 * half round: a pixel gathers from where light would spread onto it, so
 * a bright point comes out the iris's own way up.
 */
export function irisRows(iris: Iris, radius: number, scale = 1): Span[] {
  const r = radius * scale;
  const edge: [number, number][] = [];
  for (let i = 0; i < EDGE_POINTS; i++) {
    const theta = (i / EDGE_POINTS) * 2 * Math.PI;
    const rho = r * irisEdge(iris, theta);
    // Counter-clockwise on the picture as Photoshop turns (down is y), then
    // half round.
    edge.push([-rho * Math.cos(theta), rho * Math.sin(theta)]);
  }
  const rows: Span[] = [];
  const reach = Math.ceil(r);
  for (let dy = -reach; dy <= reach; dy++) {
    let a = Number.POSITIVE_INFINITY;
    let b = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < edge.length; i++) {
      const [x0, y0] = edge[i];
      const [x1, y1] = edge[(i + 1) % edge.length];
      if ((y0 - dy) * (y1 - dy) > 0 || y0 === y1) continue;
      const x = x0 + ((dy - y0) / (y1 - y0)) * (x1 - x0);
      a = Math.min(a, x);
      b = Math.max(b, x);
    }
    if (b > a) rows.push({ dy, a, b });
  }
  // Too small to have a row: one pixel.
  return rows.length ? rows : [{ dy: 0, a: -0.5, b: 0.5 }];
}

/** Running sums of one row of the planes, each channel: `(width + 1) × 4`. */
function sumsOf(planes: Planes, y: number, into: Float64Array) {
  const { width, data } = planes;
  const from = y * width * 4;
  let [r, g, b, a] = [0, 0, 0, 0];
  into[0] = into[1] = into[2] = into[3] = 0;
  for (let i = from, o = 4; o <= width * 4; i += 4, o += 4) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    a += data[i + 3];
    into[o] = r;
    into[o + 1] = g;
    into[o + 2] = b;
    into[o + 3] = a;
  }
}

/**
 * Adds the row's sum from `t0` to `t1` (pixel x covers x − ½ to x + ½,
 * the edge pixels held beyond) times `weight` into `out`, each channel.
 */
function addSpan(
  sums: Float64Array,
  row: Float32Array,
  from: number,
  width: number,
  t0: number,
  t1: number,
  weight: number,
  out: Float64Array,
  o: number,
) {
  // Each end as a whole pixel and how far into the next.
  const u0 = t0 + 0.5;
  const u1 = t1 + 0.5;
  let i0: number;
  let f0: number;
  let i1: number;
  let f1: number;
  if (u0 <= 0) {
    i0 = 0;
    f0 = u0;
  } else if (u0 >= width) {
    i0 = width;
    f0 = u0 - width;
  } else {
    i0 = Math.floor(u0);
    f0 = u0 - i0;
  }
  if (u1 <= 0) {
    i1 = 0;
    f1 = u1;
  } else if (u1 >= width) {
    i1 = width;
    f1 = u1 - width;
  } else {
    i1 = Math.floor(u1);
    f1 = u1 - i1;
  }
  // Past an edge the edge pixel is held: its value goes on.
  const p0 = from + Math.min(i0, width - 1) * 4;
  const p1 = from + Math.min(i1, width - 1) * 4;
  const s0 = i0 * 4;
  const s1 = i1 * 4;
  out[o] += weight * (sums[s1] + f1 * row[p1] - sums[s0] - f0 * row[p0]);
  out[o + 1] +=
    weight *
    (sums[s1 + 1] + f1 * row[p1 + 1] - sums[s0 + 1] - f0 * row[p0 + 1]);
  out[o + 2] +=
    weight *
    (sums[s1 + 2] + f1 * row[p1 + 2] - sums[s0 + 2] - f0 * row[p0 + 2]);
  out[o + 3] +=
    weight *
    (sums[s1 + 3] + f1 * row[p1 + 3] - sums[s0 + 3] - f0 * row[p0 + 3]);
}

/**
 * `addSpan` for every pixel of a row, from `a` to `b` round it. Between the
 * edges the ends lie as far into a pixel each time, so they are found once.
 */
function addSpans(
  sums: Float64Array,
  row: Float32Array,
  from: number,
  width: number,
  a: number,
  b: number,
  weight: number,
  out: Float64Array,
) {
  const i0 = Math.floor(a + 0.5);
  const i1 = Math.floor(b + 0.5);
  const f0 = a + 0.5 - i0;
  const f1 = b + 0.5 - i1;
  // Both ends between the edges.
  const first = Math.min(width, Math.max(0, 1 - i0));
  const last = Math.max(first, Math.min(width, width - 1 - i1));
  for (let x = 0; x < first; x++)
    addSpan(sums, row, from, width, x + a, x + b, weight, out, x * 4);
  for (let x = last; x < width; x++)
    addSpan(sums, row, from, width, x + a, x + b, weight, out, x * 4);
  const far = (i1 - i0) * 4;
  const end = last * 4;
  for (let o = first * 4, s0 = (first + i0) * 4; o < end; o++, s0++) {
    const s1 = s0 + far;
    out[o] +=
      weight *
      (sums[s1] + f1 * row[from + s1] - sums[s0] - f0 * row[from + s0]);
  }
}

/** The planes shrunk `factor` times, each pixel the mean of its block. */
function shrink(planes: Planes, factor: number): Planes {
  const { width, height, data } = planes;
  const w = Math.ceil(width / factor);
  const h = Math.ceil(height / factor);
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y1 = Math.min(height, (y + 1) * factor);
    for (let x = 0; x < w; x++) {
      const x1 = Math.min(width, (x + 1) * factor);
      let n = 0;
      const o = (y * w + x) * 4;
      for (let sy = y * factor; sy < y1; sy++) {
        for (let sx = x * factor; sx < x1; sx++) {
          const i = (sy * width + sx) * 4;
          out[o] += data[i];
          out[o + 1] += data[i + 1];
          out[o + 2] += data[i + 2];
          out[o + 3] += data[i + 3];
          n++;
        }
      }
      for (let c = 0; c < 4; c++) out[o + c] /= n;
    }
  }
  return { width: w, height: h, data: out };
}

/** Where each of `count` pixels lies between those of a side of `from`: the one before, the one after, and how far to it. */
function between(count: number, from: number, factor: number) {
  const before = new Int32Array(count);
  const after = new Int32Array(count);
  const share = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const at = Math.min(from - 1, Math.max(0, (i + 0.5) / factor - 0.5));
    before[i] = Math.floor(at);
    after[i] = Math.min(from - 1, before[i] + 1);
    share[i] = at - before[i];
  }
  return { before, after, share };
}

/** The small planes grown back to `width` × `height`, mixed between pixels. */
function grow(small: Planes, factor: number, width: number, height: number) {
  const out = new Float32Array(width * height * 4);
  const { width: w, height: h, data } = small;
  const across = between(width, w, factor);
  const down = between(height, h, factor);
  for (let y = 0, o = 0; y < height; y++) {
    const top = down.before[y] * w;
    const bottom = down.after[y] * w;
    const ty = down.share[y];
    for (let x = 0; x < width; x++) {
      const x0 = across.before[x];
      const x1 = across.after[x];
      const tx = across.share[x];
      for (let c = 0; c < 4; c++, o++) {
        const high =
          data[(top + x0) * 4 + c] * (1 - tx) + data[(top + x1) * 4 + c] * tx;
        const low =
          data[(bottom + x0) * 4 + c] * (1 - tx) +
          data[(bottom + x1) * 4 + c] * tx;
        out[o] = high * (1 - ty) + low * ty;
      }
    }
  }
  return { width, height, data: out };
}

/** Each pixel the mean of the iris round it, at the planes' own size. */
function gather(planes: Planes, iris: Iris, radius: number): Planes {
  const { width, height, data } = planes;
  const parts = PARTS[iris.bokeh].map((part) => ({
    ...part,
    rows: irisRows(iris, radius, part.scale),
  }));
  const area = parts.reduce(
    (sum, part) =>
      sum + part.weight * part.rows.reduce((s, row) => s + row.b - row.a, 0),
    0,
  );
  const reach = Math.ceil(radius);
  // The running sums of the rows in reach, kept round as rows go by.
  const window = 2 * reach + 1;
  const sums = Array.from(
    { length: window },
    () => new Float64Array((width + 1) * 4),
  );
  const held = new Int32Array(window).fill(-1);
  const sumsAt = (y: number) => {
    const at = Math.min(height - 1, Math.max(0, y));
    const slot = ((at % window) + window) % window;
    if (held[slot] !== at) {
      sumsOf(planes, at, sums[slot]);
      held[slot] = at;
    }
    return { sums: sums[slot], from: at * width * 4 };
  };
  const half = Math.hypot(width, height) / 2 || 1;
  const out = new Float32Array(data.length);
  const line = new Float64Array(width * 4);
  for (let y = 0; y < height; y++) {
    line.fill(0);
    const at = y * width * 4;
    if (iris.bokeh !== 'cat-eye') {
      for (const { rows, weight } of parts) {
        for (const { dy, a, b } of rows) {
          // Rows past an edge are the edge's.
          const { sums: s, from } = sumsAt(y + dy);
          addSpans(s, data, from, width, a, b, weight, line);
        }
      }
      for (let i = 0; i < line.length; i++) out[at + i] = line[i] / area;
      continue;
    }
    const reads = parts[0].rows.map((row) => sumsAt(y + row.dy));
    for (let x = 0; x < width; x++) {
      const o = x * 4;
      // The cut: a circle moved out from the middle, more the farther out.
      const ox = ((x + 0.5 - width / 2) / half) * CAT_EYE * radius;
      const oy = ((y + 0.5 - height / 2) / half) * CAT_EYE * radius;
      let weight = 0;
      for (const [i, row] of parts[0].rows.entries()) {
        const across = row.dy - oy;
        if (Math.abs(across) >= radius) continue;
        const wide = Math.sqrt(radius * radius - across * across);
        const a = Math.max(row.a, ox - wide);
        const b = Math.min(row.b, ox + wide);
        if (b <= a) continue;
        const { sums: s, from } = reads[i];
        addSpan(s, data, from, width, x + a, x + b, 1, line, o);
        weight += b - a;
      }
      for (let c = 0; c < 4; c++) {
        out[at + o + c] = weight > 0 ? line[o + c] / weight : data[at + o + c];
      }
    }
  }
  return { width, height, data: out };
}

/**
 * The planes out of focus through `iris`, `radius` pixels from its middle
 * to a corner. Highlights are the caller's: bright spots, boosted first,
 * bloom into the iris's shape.
 */
export function apertureBlur(
  planes: Planes,
  radius: number,
  iris: Iris = SIX_BLADES,
): Planes {
  if (radius < 0.5) return planes;
  const factor = Math.max(1, Math.ceil(radius / MAX_RADIUS));
  if (factor === 1) return gather(planes, iris, radius);
  const small = gather(shrink(planes, factor), iris, radius / factor);
  return grow(small, factor, planes.width, planes.height);
}
