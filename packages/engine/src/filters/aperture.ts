/*
 * Out of focus through a lens's aperture: Photoshop's Lens Blur iris (its
 * blades, how curved they are, how it is turned) and Lightroom's bokeh
 * (plain, bubble, ring, cat's eye). The iris is a convex shape of even
 * weight, so each of its rows is one span: with a row of running sums any
 * span's sum is two reads, and a pixel costs two reads a row, not one a
 * tap. An iris of a few pixels has more strips than rows, or it would be
 * as wide as its middle and nothing tall (`SMALL_RADIUS`). Bubble and ring are the shape less a smaller one (a bright rim, a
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
export const MAX_RADIUS = 8;

/**
 * Under this many pixels round, each pixel row's share of the iris is cut
 * in `STRIPS` between where the iris begins and ends in it; from here on a
 * row is its middle line alone.
 */
const SMALL_RADIUS = 4;
const STRIPS = 8;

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
export const CAT_EYE = 1.2;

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

/**
 * One strip of a shape: from `a` to `b` pixels across, its middle `y` down
 * in the pixel row `dy`, `tall` of a pixel high.
 */
type Span = {
  dy: number;
  y: number;
  a: number;
  b: number;
  tall: number;
};

/** The shape's edge as points, clockwise or not, in pixels from its middle. */
type Edge = [number, number][];

/** From where to where the shape is wide at `y` down (`b` not past `a`: nowhere). */
function widthAt(edge: Edge, y: number): { a: number; b: number } {
  let a = Number.POSITIVE_INFINITY;
  let b = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < edge.length; i++) {
    const [x0, y0] = edge[i];
    const [x1, y1] = edge[(i + 1) % edge.length];
    if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue;
    const x = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
    a = Math.min(a, x);
    b = Math.max(b, x);
  }
  return { a, b };
}

/** The pixel row `dy`'s strips of a small shape, between its top and its bottom. */
function stripsOf(edge: Edge, dy: number): { y: number; tall: number }[] {
  const down = edge.map(([, y]) => y);
  const top = Math.max(dy - 0.5, Math.min(...down));
  const tall = (Math.min(dy + 0.5, Math.max(...down)) - top) / STRIPS;
  if (tall <= 0) return [];
  return Array.from({ length: STRIPS }, (_, k) => ({
    y: top + (k + 0.5) * tall,
    tall,
  }));
}

/**
 * The rows of the iris `radius` pixels round, scaled by `scale`, turned
 * half round: a pixel gathers from where light would spread onto it, so
 * a bright point comes out the iris's own way up.
 */
export function irisRows(iris: Iris, radius: number, scale = 1): Span[] {
  const r = radius * scale;
  const edge: Edge = [];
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
    const strips =
      radius < SMALL_RADIUS ? stripsOf(edge, dy) : [{ y: dy, tall: 1 }];
    for (const { y, tall } of strips) {
      const { a, b } = widthAt(edge, y);
      if (b > a) rows.push({ dy, y, a, b, tall });
    }
  }
  // Too small to have a row: one pixel.
  return rows.length ? rows : [{ dy: 0, y: 0, a: -0.5, b: 0.5, tall: 1 }];
}

/** Running sums of one row of the planes, each channel: `(width + 1) × 4`. */
function sumsOf(planes: Planes, y: number, into: Float64Array) {
  const { width, data } = planes;
  const from = y * width * 4;
  into[0] = into[1] = into[2] = into[3] = 0;
  for (let x = 0; x < width; x++) {
    for (let c = 0; c < 4; c++) {
      into[(x + 1) * 4 + c] = into[x * 4 + c] + data[from + x * 4 + c];
    }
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
  out[0] += weight * (sums[s1] + f1 * row[p1] - sums[s0] - f0 * row[p0]);
  out[1] +=
    weight *
    (sums[s1 + 1] + f1 * row[p1 + 1] - sums[s0 + 1] - f0 * row[p0 + 1]);
  out[2] +=
    weight *
    (sums[s1 + 2] + f1 * row[p1 + 2] - sums[s0 + 2] - f0 * row[p0 + 2]);
  out[3] +=
    weight *
    (sums[s1 + 3] + f1 * row[p1 + 3] - sums[s0 + 3] - f0 * row[p0 + 3]);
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

/** The small planes grown back to `width` × `height`, mixed between pixels. */
function grow(small: Planes, factor: number, width: number, height: number) {
  const out = new Float32Array(width * height * 4);
  const { width: w, height: h, data } = small;
  for (let y = 0; y < height; y++) {
    const fy = Math.min(h - 1, Math.max(0, (y + 0.5) / factor - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(h - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) / factor - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = fx - x0;
      const o = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top =
          data[(y0 * w + x0) * 4 + c] * (1 - tx) +
          data[(y0 * w + x1) * 4 + c] * tx;
        const bottom =
          data[(y1 * w + x0) * 4 + c] * (1 - tx) +
          data[(y1 * w + x1) * 4 + c] * tx;
        out[o + c] = top * (1 - ty) + bottom * ty;
      }
    }
  }
  return { width, height, data: out };
}

/** The shapes that make the iris, each with its rows and weight, and the area they weigh together. */
function irisParts(iris: Iris, radius: number) {
  const parts = PARTS[iris.bokeh].map((part) => ({
    ...part,
    rows: irisRows(iris, radius, part.scale),
  }));
  const area = parts.reduce(
    (sum, part) =>
      sum +
      part.weight *
        part.rows.reduce((s, { a, b, tall }) => s + tall * b - tall * a, 0),
    0,
  );
  return { parts, area };
}

/**
 * What a pixel gathers through an iris at most `MAX_RADIUS` round, for a
 * shader, four numbers each: runs of pixels side by side that count alike
 * (how far down, from and to across, each one's share of the whole); or
 * for the cat's eye, whose shape is another at every pixel, its strips to
 * be cut there (the middle down, from and to across, how tall).
 */
export function irisTable(iris: Iris, radius: number): Float32Array {
  const { parts, area } = irisParts(iris, radius);
  if (iris.bokeh === 'cat-eye') {
    return Float32Array.from(
      parts[0].rows.flatMap(({ y, a, b, tall }) => [y, a, b, tall]),
    );
  }
  const runs: number[] = [];
  const side = 2 * MAX_RADIUS + 1;
  for (let dy = -MAX_RADIUS; dy <= MAX_RADIUS; dy++) {
    const shares = new Float64Array(side);
    for (const { weight, rows } of parts) {
      for (const row of rows) {
        if (row.dy !== dy) continue;
        for (let dx = Math.round(row.a); dx <= Math.round(row.b); dx++) {
          const cover = Math.min(row.b, dx + 0.5) - Math.max(row.a, dx - 0.5);
          shares[dx + MAX_RADIUS] += (cover * row.tall * weight) / area;
        }
      }
    }
    for (let from = 0, to = 0; from < side; from = to) {
      while (to < side && shares[to] === shares[from]) to++;
      if (shares[from]) {
        runs.push(dy, from - MAX_RADIUS, to - 1 - MAX_RADIUS, shares[from]);
      }
    }
  }
  return Float32Array.from(runs);
}

/** Each pixel the mean of the iris round it, at the planes' own size. */
function gather(planes: Planes, iris: Iris, radius: number): Planes {
  const { width, height, data } = planes;
  const { parts, area } = irisParts(iris, radius);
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
  const catEye = iris.bokeh === 'cat-eye';
  const half = Math.hypot(width, height) / 2 || 1;
  const out = new Float32Array(data.length);
  const pixel = new Float64Array(4);
  for (let y = 0; y < height; y++) {
    // Each part's rows' running sums; rows past an edge are the edge's.
    const reads = parts.map((part) =>
      part.rows.map((row) => sumsAt(y + row.dy)),
    );
    for (let x = 0; x < width; x++) {
      pixel.fill(0);
      let weight = area;
      if (catEye) {
        // The cut: a circle moved out from the middle, more the farther out.
        const ox = ((x + 0.5 - width / 2) / half) * CAT_EYE * radius;
        const oy = ((y + 0.5 - height / 2) / half) * CAT_EYE * radius;
        weight = 0;
        for (const [i, row] of parts[0].rows.entries()) {
          const across = row.y - oy;
          if (Math.abs(across) >= radius) continue;
          const wide = Math.sqrt(radius * radius - across * across);
          const a = Math.max(row.a, ox - wide);
          const b = Math.min(row.b, ox + wide);
          if (b <= a) continue;
          const { sums: s, from } = reads[0][i];
          addSpan(s, data, from, width, x + a, x + b, row.tall, pixel);
          weight += row.tall * (b - a);
        }
      } else {
        for (const [p, part] of parts.entries()) {
          for (const [i, row] of part.rows.entries()) {
            const { sums: s, from } = reads[p][i];
            addSpan(
              s,
              data,
              from,
              width,
              x + row.a,
              x + row.b,
              part.weight * row.tall,
              pixel,
            );
          }
        }
      }
      const o = (y * width + x) * 4;
      if (weight <= 0) {
        for (let c = 0; c < 4; c++) out[o + c] = data[o + c];
        continue;
      }
      for (let c = 0; c < 4; c++) out[o + c] = pixel[c] / weight;
    }
  }
  return { width, height, data: out };
}

/** How many times smaller a copy an iris `radius` pixels round is worked out on. */
export const shrinkFor = (radius: number) =>
  Math.max(1, Math.ceil(radius / MAX_RADIUS));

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
  const factor = shrinkFor(radius);
  if (factor === 1) return gather(planes, iris, radius);
  const small = gather(shrink(planes, factor), iris, radius / factor);
  return grow(small, factor, planes.width, planes.height);
}
