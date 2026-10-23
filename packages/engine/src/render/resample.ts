/*
 * Drawing a picture bent through a mesh, pixel by pixel: what perspective
 * and warp need that a canvas transform cannot do. Plain typed arrays, so
 * the worker and the tests (in Node) run the same code.
 *
 * The picture is kept premultiplied in levels of halves (a mip chain). Each
 * triangle of the mesh reads the level that matches how much it shrinks the
 * picture, blending the two nearest (trilinear), so a far, small corner of a
 * perspective is smooth, not sparkly. Outside the picture reads clear, so
 * its edges come out softened over a pixel instead of jagged.
 */

/** RGBA pixels, row by row. */
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };

/**
 * RGBA in floats, row by row: the same drawing worked out without
 * rounding, what the GPU engine's resampling (`render/gpu/resample.ts`)
 * is checked against.
 */
export type FloatPixels = { data: Float32Array; width: number; height: number };

type Raster = Pixels | FloatPixels;

/** Multiplies color by alpha, in place. */
export function premultiply(pixels: Pixels): Pixels {
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 255) continue;
    data[i] = (data[i] * a + 127) / 255;
    data[i + 1] = (data[i + 1] * a + 127) / 255;
    data[i + 2] = (data[i + 2] * a + 127) / 255;
  }
  return pixels;
}

/** Divides color by alpha again, in place. */
export function unpremultiply(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 255 || a === 0) continue;
    data[i] = (data[i] * 255) / a;
    data[i + 1] = (data[i + 1] * 255) / a;
    data[i + 2] = (data[i + 2] * 255) / a;
  }
}

/**
 * The picture and its halves, down to one pixel (premultiplied in,
 * premultiplied out). Bytes are rounded half up; floats are not rounded.
 */
export function mipLevels<P extends Raster>(base: P, most = 14): P[] {
  const levels = [base];
  let level: Raster = base;
  const floats = base.data instanceof Float32Array;
  const half = floats ? 0 : 2;
  while ((level.width > 1 || level.height > 1) && levels.length < most) {
    const width = Math.max(1, Math.ceil(level.width / 2));
    const height = Math.max(1, Math.ceil(level.height / 2));
    const data = floats
      ? new Float32Array(width * height * 4)
      : new Uint8ClampedArray(width * height * 4);
    const from = level.data;
    const w = level.width;
    const h = level.height;
    for (let y = 0; y < height; y++) {
      const y0 = Math.min(h - 1, y * 2);
      const y1 = Math.min(h - 1, y * 2 + 1);
      for (let x = 0; x < width; x++) {
        const x0 = Math.min(w - 1, x * 2);
        const x1 = Math.min(w - 1, x * 2 + 1);
        const a = (y0 * w + x0) * 4;
        const b = (y0 * w + x1) * 4;
        const c = (y1 * w + x0) * 4;
        const d = (y1 * w + x1) * 4;
        const o = (y * width + x) * 4;
        for (let k = 0; k < 4; k++) {
          data[o + k] =
            (from[a + k] + from[b + k] + from[c + k] + from[d + k] + half) / 4;
        }
      }
    }
    level = { data, width, height } as P;
    levels.push(level as P);
  }
  return levels;
}

/**
 * How much a triangle of a mesh shrinks the picture, as a level of its
 * halves (0 when it does not shrink it, at most `top`): `area` is its
 * cross product in pixels where it lands, `uvArea` in 0–1 of the picture,
 * `base` the picture's size. A triangle only turned or moved keeps its
 * size: rounding in its areas doesn't count as shrinking (it would read
 * that triangle bilinearly and its neighbour bicubically).
 */
export function triangleLod(
  area: number,
  uvArea: number,
  base: { width: number; height: number },
  top: number,
): number {
  const ratio = Math.abs(uvArea * base.width * base.height) / Math.abs(area);
  return ratio > 1 + SAME_SIZE ? Math.min(top, 0.5 * Math.log2(ratio)) : 0;
}

/** How far apart two areas may be from rounding alone (relative). */
const SAME_SIZE = 1e-9;

/** Catmull-Rom's weights for the four pixels round a point `t` (0–1) past the second. */
export function cubicWeights(t: number): [number, number, number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    -0.5 * t3 + t2 - 0.5 * t,
    1.5 * t3 - 2.5 * t2 + 1,
    -1.5 * t3 + 2 * t2 + 0.5 * t,
    0.5 * t3 - 0.5 * t2,
  ];
}

/** Adds the picture at (u, v) in 0–1, read bicubically (Catmull-Rom), clear outside. */
function addCubic(level: Raster, u: number, v: number, out: Float64Array) {
  const { data, width, height } = level;
  const x = u * width - 0.5;
  const y = v * height - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const wx = cubicWeights(x - x0);
  const wy = cubicWeights(y - y0);
  for (let j = 0; j < 4; j++) {
    const ty = y0 - 1 + j;
    if (ty < 0 || ty >= height) continue;
    for (let i = 0; i < 4; i++) {
      const tx = x0 - 1 + i;
      if (tx < 0 || tx >= width) continue;
      const w = wx[i] * wy[j];
      const at = (ty * width + tx) * 4;
      out[0] += data[at] * w;
      out[1] += data[at + 1] * w;
      out[2] += data[at + 2] * w;
      out[3] += data[at + 3] * w;
    }
  }
}

/** Adds `weight` × the picture at (u, v) in 0–1, read bilinearly, clear outside. */
function addSample(
  level: Raster,
  u: number,
  v: number,
  weight: number,
  out: Float64Array,
) {
  const { data, width, height } = level;
  const x = u * width - 0.5;
  const y = v * height - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  for (let k = 0; k < 4; k++) {
    const tx = x0 + (k & 1);
    const ty = y0 + (k >> 1);
    if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
    const w = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy) * weight;
    if (!w) continue;
    const i = (ty * width + tx) * 4;
    out[0] += data[i] * w;
    out[1] += data[i + 1] * w;
    out[2] += data[i + 2] * w;
    out[3] += data[i + 3] * w;
  }
}

/**
 * Draws a picture (as `mipLevels`) through a mesh into `dest`
 * (premultiplied, clear where nothing lands): `points` are where the
 * picture's grid lands in `dest`'s pixels, (columns + 1) × (rows + 1) of
 * them row by row, the picture's grid point (i, j) being (i / columns,
 * j / rows) of it. Each cell is two triangles, mapped straight. With
 * `cubic`, where the picture is not shrunk it is read bicubically (as a
 * canvas's high-quality drawing enlarges), otherwise bilinearly.
 */
export function drawMesh<P extends Raster>(
  levels: P[],
  dest: P,
  points: ArrayLike<number>,
  columns: number,
  rows: number,
  cubic = false,
) {
  const { width, height, data } = dest;
  const written = new Uint8Array(width * height);
  const base = levels[0];
  const top = levels.length - 1;
  const acc = new Float64Array(4);

  const triangle = (
    ax: number,
    ay: number,
    au: number,
    av: number,
    bx: number,
    by: number,
    bu: number,
    bv: number,
    cx: number,
    cy: number,
    cu: number,
    cv: number,
    fringe: boolean,
  ) => {
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) return;
    const lod = triangleLod(
      area,
      (bu - au) * (cv - av) - (bv - av) * (cu - au),
      base,
      top,
    );
    const l0 = Math.floor(lod);
    const l1 = Math.min(top, l0 + 1);
    const between = lod - l0;
    // Heights over each side: a weight times one is a distance in pixels.
    const ha = Math.abs(area) / Math.hypot(cx - bx, cy - by);
    const hb = Math.abs(area) / Math.hypot(ax - cx, ay - cy);
    const hc = Math.abs(area) / Math.hypot(bx - ax, by - ay);
    const pad = fringe ? 1 : 0;
    const left = Math.max(0, Math.floor(Math.min(ax, bx, cx) - pad));
    const right = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx) + pad));
    const upper = Math.max(0, Math.floor(Math.min(ay, by, cy) - pad));
    const lower = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy) + pad));
    for (let y = upper; y <= lower; y++) {
      const py = y + 0.5;
      for (let x = left; x <= right; x++) {
        const index = y * width + x;
        if (written[index]) continue;
        const px = x + 0.5;
        const wa = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const wb = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const wc = 1 - wa - wb;
        if (fringe) {
          // Within a pixel of the edge: the picture's clear border fades it.
          if (wa * ha < -1 || wb * hb < -1 || wc * hc < -1) continue;
        } else if (wa < -1e-9 || wb < -1e-9 || wc < -1e-9) {
          continue;
        }
        written[index] = 1;
        const u = wa * au + wb * bu + wc * cu;
        const v = wa * av + wb * bv + wc * cv;
        acc.fill(0);
        if (cubic && lod === 0) {
          addCubic(base, u, v, acc);
        } else {
          addSample(levels[l0], u, v, 1 - between, acc);
          if (between > 0) addSample(levels[l1], u, v, between, acc);
        }
        const o = index * 4;
        data[o] = acc[0];
        data[o + 1] = acc[1];
        data[o + 2] = acc[2];
        data[o + 3] = acc[3];
      }
    }
  };

  const across = columns + 1;
  for (const fringe of [false, true]) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const p00 = (j * across + i) * 2;
        const p10 = p00 + 2;
        const p01 = p00 + across * 2;
        const p11 = p01 + 2;
        const u0 = i / columns;
        const u1 = (i + 1) / columns;
        const v0 = j / rows;
        const v1 = (j + 1) / rows;
        triangle(
          points[p00],
          points[p00 + 1],
          u0,
          v0,
          points[p10],
          points[p10 + 1],
          u1,
          v0,
          points[p11],
          points[p11 + 1],
          u1,
          v1,
          fringe,
        );
        triangle(
          points[p00],
          points[p00 + 1],
          u0,
          v0,
          points[p11],
          points[p11 + 1],
          u1,
          v1,
          points[p01],
          points[p01 + 1],
          u0,
          v1,
          fringe,
        );
      }
    }
  }
}
