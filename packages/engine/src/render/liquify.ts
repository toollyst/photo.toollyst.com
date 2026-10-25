import type { Stroke } from '../core/types';
import type { FloatPixels, Pixels } from './resample';
import { drawnSoFar, keepDrawn, strokeKeys } from './stroke-cache';

/*
 * Liquify: brush strokes that move the picture instead of painting on it.
 * The strokes build a displacement field, how far each spot reads from,
 * on a grid FIELD_SIDE across whatever the image's size, so a
 * quick preview and the full-size result bend the same. Plain typed arrays,
 * so the worker and the tests run the same code.
 *
 * Each dab of a brush changes the field so that the picture shows what it
 * showed a little way off: D'(p) = D(p − δ) − δ, with δ how far the dab
 * moves the spot at p (along the stroke for push, out from or in to the
 * brush's middle for bloat and pucker, round it for twirl). Restore shrinks
 * D back toward nothing. The field the earlier strokes made is kept, so
 * a new stroke moves only itself on (`stroke-cache.ts`).
 */

/** The field's longer side, in its own cells. */
const FIELD_SIDE = 1024;

/** How far each spot reads from, in cells of the field (`width` × `height`). */
export type LiquifyField = {
  width: number;
  height: number;
  dx: Float32Array;
  dy: Float32Array;
  /** The cells any stroke touched: left, top, right, bottom (inclusive). */
  touched: [number, number, number, number];
};

/** Cells between the spots a smooth field is worked out at. */
const STEP = 4;

/**
 * The field of a smooth displacement (`at`: how far the spot at a point,
 * in px of an image of `width` × `height`, reads from, in px) within
 * `bounds` (px), zero elsewhere. Smooth (its narrowest part spans dozens of
 * cells), so it is worked out every STEP cells and filled in between. Null
 * when the bounds miss the image.
 */
export function smoothField(
  width: number,
  height: number,
  bounds: { left: number; top: number; right: number; bottom: number },
  at: (q: { x: number; y: number }) => { x: number; y: number },
): LiquifyField | null {
  const size = fieldSize(width, height);
  const kx = size.width / width;
  const ky = size.height / height;
  const dx = new Float32Array(size.width * size.height);
  const dy = new Float32Array(size.width * size.height);
  const left = Math.max(0, Math.floor(bounds.left * kx));
  const right = Math.min(size.width - 1, Math.ceil(bounds.right * kx));
  const top = Math.max(0, Math.floor(bounds.top * ky));
  const bottom = Math.min(size.height - 1, Math.ceil(bounds.bottom * ky));
  if (left > right || top > bottom) return null;
  const columns = Math.ceil((right - left) / STEP) + 1;
  const rows = Math.ceil((bottom - top) / STEP) + 1;
  const gx = new Float32Array(columns * rows);
  const gy = new Float32Array(columns * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = left + i * STEP;
      const y = top + j * STEP;
      const d = at({ x: (x + 0.5) / kx, y: (y + 0.5) / ky });
      gx[j * columns + i] = d.x * kx;
      gy[j * columns + i] = d.y * ky;
    }
  }
  for (let y = top; y <= bottom; y++) {
    const fy = (y - top) / STEP;
    const j0 = Math.min(rows - 1, Math.floor(fy));
    const j1 = Math.min(rows - 1, j0 + 1);
    const v = fy - j0;
    for (let x = left; x <= right; x++) {
      const fx = (x - left) / STEP;
      const i0 = Math.min(columns - 1, Math.floor(fx));
      const i1 = Math.min(columns - 1, i0 + 1);
      const u = fx - i0;
      const mix = (g: Float32Array) =>
        (g[j0 * columns + i0] * (1 - u) + g[j0 * columns + i1] * u) * (1 - v) +
        (g[j1 * columns + i0] * (1 - u) + g[j1 * columns + i1] * u) * v;
      dx[y * size.width + x] = mix(gx);
      dy[y * size.width + x] = mix(gy);
    }
  }
  return { ...size, dx, dy, touched: [left, top, right, bottom] };
}

/** Strength 1–100 as a share of the most a dab moves things. */
const BLOAT = 0.25;
const TWIRL = 0.15;
const RESTORE = 0.5;

/**
 * The field's size for an image: its shape, FIELD_SIDE across whatever the
 * image's size, so a preview and the full-size result get the same field.
 */
export function fieldSize(width: number, height: number) {
  const scale = FIELD_SIDE / Math.max(width, height);
  return {
    width: Math.max(2, Math.round(width * scale)),
    height: Math.max(2, Math.round(height * scale)),
  };
}

/** Reads a field bilinearly at (x, y) in cells, edges held. */
function read(
  values: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
): number {
  const fx = Math.min(width - 1, Math.max(0, x - 0.5));
  const fy = Math.min(height - 1, Math.max(0, y - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const u = fx - x0;
  const v = fy - y0;
  return (
    (values[y0 * width + x0] * (1 - u) + values[y0 * width + x1] * u) *
      (1 - v) +
    (values[y1 * width + x0] * (1 - u) + values[y1 * width + x1] * u) * v
  );
}

/**
 * The field the strokes make on an image of `width` × `height` (any scale:
 * strokes are in 0–1 units, sizes in % of the shorter side). Null when no
 * stroke moves anything.
 */
export function liquifyField(
  strokes: readonly Stroke[],
  width: number,
  height: number,
): LiquifyField | null {
  const size = fieldSize(width, height);
  const fw = size.width;
  const fh = size.height;
  // The field the longest run of the strokes made, kept: a new stroke
  // moves it on, alone (`stroke-cache.ts`).
  const keys = strokeKeys(`liquify ${fw}x${fh}`, strokes);
  const start = drawnSoFar<KeptField>(keys);
  const dx = start ? start.value.dx.slice() : new Float32Array(fw * fh);
  const dy = start ? start.value.dy.slice() : new Float32Array(fw * fh);
  const touched: [number, number, number, number] = start
    ? [...start.value.touched]
    : [fw, fh, -1, -1];
  const short = Math.min(fw, fh);

  const dab = (
    cx: number,
    cy: number,
    radius: number,
    mode: NonNullable<Stroke['mode']>,
    k: number,
    mx: number,
    my: number,
  ) => {
    const reach =
      mode === 'push'
        ? Math.hypot(mx, my) * k
        : mode === 'restore'
          ? 0
          : radius * Math.max(BLOAT, TWIRL) * k;
    const left = Math.max(0, Math.floor(cx - radius));
    const right = Math.min(fw - 1, Math.ceil(cx + radius));
    const top = Math.max(0, Math.floor(cy - radius));
    const bottom = Math.min(fh - 1, Math.ceil(cy + radius));
    if (left > right || top > bottom) return;
    // What the field held before this dab, around where it reads from.
    const pad = Math.ceil(reach) + 2;
    const sl = Math.max(0, left - pad);
    const st = Math.max(0, top - pad);
    const sw = Math.min(fw - 1, right + pad) - sl + 1;
    const sh = Math.min(fh - 1, bottom + pad) - st + 1;
    const ox = new Float32Array(sw * sh);
    const oy = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++) {
      const from = (st + y) * fw + sl;
      ox.set(dx.subarray(from, from + sw), y * sw);
      oy.set(dy.subarray(from, from + sw), y * sw);
    }
    const r2 = radius * radius;
    let moved = false;
    for (let y = top; y <= bottom; y++) {
      const py = y + 0.5;
      for (let x = left; x <= right; x++) {
        const px = x + 0.5;
        const d2 = (px - cx) ** 2 + (py - cy) ** 2;
        if (d2 >= r2) continue;
        const f = (1 - d2 / r2) ** 2;
        const index = y * fw + x;
        if (mode === 'restore') {
          const keep = 1 - f * k * RESTORE;
          dx[index] *= keep;
          dy[index] *= keep;
          moved = true;
          continue;
        }
        let sx = 0;
        let sy = 0;
        if (mode === 'push') {
          sx = mx * f * k;
          sy = my * f * k;
        } else if (mode === 'bloat' || mode === 'pucker') {
          const s = (mode === 'bloat' ? 1 : -1) * f * k * BLOAT;
          sx = (px - cx) * s;
          sy = (py - cy) * s;
        } else {
          // Twirl: read from a little way back round the middle.
          const angle = -f * k * TWIRL;
          const rx = px - cx;
          const ry = py - cy;
          sx = px - (cx + rx * Math.cos(angle) - ry * Math.sin(angle));
          sy = py - (cy + rx * Math.sin(angle) + ry * Math.cos(angle));
        }
        if (!sx && !sy) continue;
        const qx = px - sx - sl;
        const qy = py - sy - st;
        dx[index] = read(ox, sw, sh, qx, qy) - sx;
        dy[index] = read(oy, sw, sh, qx, qy) - sy;
        moved = true;
      }
    }
    if (moved) {
      touched[0] = Math.min(touched[0], left);
      touched[1] = Math.min(touched[1], top);
      touched[2] = Math.max(touched[2], right);
      touched[3] = Math.max(touched[3], bottom);
    }
  };

  for (const stroke of strokes.slice(start?.done ?? 0)) {
    const mode = stroke.mode ?? 'push';
    const k = (stroke.strength ?? 50) / 100;
    // As small as a pixel across, as Photoshop's smallest brush.
    const radius = Math.max(0.5, ((stroke.size / 100) * short) / 2);
    const spacing = Math.max(0.5, radius / 4);
    const { points } = stroke;
    // The last dab, and how far along the stroke it was.
    let dabX = points[0] * fw;
    let dabY = points[1] * fh;
    if (mode !== 'push') dab(dabX, dabY, radius, mode, k, 0, 0);
    let since = 0;
    for (let i = 2; i < points.length; i += 2) {
      const ax = points[i - 2] * fw;
      const ay = points[i - 1] * fh;
      const bx = points[i] * fw;
      const by = points[i + 1] * fh;
      const length = Math.hypot(bx - ax, by - ay);
      let at = spacing - since;
      while (at <= length) {
        const x = ax + ((bx - ax) * at) / length;
        const y = ay + ((by - ay) * at) / length;
        dab(x, y, radius, mode, k, x - dabX, y - dabY);
        dabX = x;
        dabY = y;
        at += spacing;
      }
      since = length - (at - spacing);
    }
    // A push takes the picture all the way to where the stroke ends.
    const endX = points[points.length - 2] * fw;
    const endY = points[points.length - 1] * fh;
    if (mode === 'push' && (endX !== dabX || endY !== dabY)) {
      dab(endX, endY, radius, mode, k, endX - dabX, endY - dabY);
    }
  }
  if (strokes.length > (start?.done ?? 0)) {
    keepDrawn<KeptField>(
      keys,
      start?.done ?? null,
      { dx: dx.slice(), dy: dy.slice(), touched: [...touched] },
      (dx.length + dy.length) * 4,
      () => {},
    );
  }
  if (touched[2] < 0) return null;
  return { width: fw, height: fh, dx, dy, touched };
}

/** A liquify field the strokes so far made, kept to go on from. */
type KeptField = Pick<LiquifyField, 'dx' | 'dy' | 'touched'>;

/**
 * Where a field reaches on a `width` × `height` picture: the field's cells
 * per pixel (`kx`, `ky`) and the pixels the strokes may have moved
 * (`left`–`right`, `top`–`bottom`, inclusive). What the GPU's field pass
 * (`gpu/field-remap.ts`) is given.
 */
export function fieldReach(field: LiquifyField, width: number, height: number) {
  const kx = field.width / width;
  const ky = field.height / height;
  const [l, t, r, b] = field.touched;
  return {
    kx,
    ky,
    left: Math.max(0, Math.floor(l / kx) - 1),
    right: Math.min(width - 1, Math.ceil((r + 1) / kx) + 1),
    top: Math.max(0, Math.floor(t / ky) - 1),
    bottom: Math.min(height - 1, Math.ceil((b + 1) / ky) + 1),
  };
}

/**
 * How a `width` × `height` picture reads through a field: where it reaches
 * (`fieldReach`), and where one of its pixels reads the picture (pixels,
 * centers at whole numbers, held within it), or null where it doesn't move.
 */
function fieldReader(field: LiquifyField, width: number, height: number) {
  const reach = fieldReach(field, width, height);
  const { kx, ky } = reach;
  return {
    ...reach,
    at(x: number, y: number): [number, number] | null {
      const fx = (x + 0.5) * kx;
      const fy = (y + 0.5) * ky;
      const ddx = read(field.dx, field.width, field.height, fx, fy) / kx;
      const ddy = read(field.dy, field.width, field.height, fx, fy) / ky;
      if (Math.abs(ddx) < 1e-3 && Math.abs(ddy) < 1e-3) return null;
      return [
        Math.min(width - 1, Math.max(0, x + ddx)),
        Math.min(height - 1, Math.max(0, y + ddy)),
      ];
    },
  };
}

/**
 * Where each pixel of a `width` × `height` picture reads it through the
 * field, as `displacePixels` reads: x, y pairs row by row (pixels, centers
 * at whole numbers), `keep` as the x where a pixel stays as it is.
 */
export function fieldMap(
  field: LiquifyField,
  width: number,
  height: number,
  keep: number,
): Float32Array {
  const map = new Float32Array(width * height * 2);
  for (let i = 0; i < map.length; i += 2) map[i] = keep;
  const { left, top, right, bottom, at } = fieldReader(field, width, height);
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const from = at(x, y);
      if (!from) continue;
      const o = (y * width + x) * 2;
      map[o] = from[0];
      map[o + 1] = from[1];
    }
  }
  return map;
}

/**
 * The picture read through a field, into `out` (same size): each pixel
 * shows the picture where the field says, read bilinearly, alpha weighted,
 * edges held. Pixels the strokes never reached are copied. Bytes, or
 * floats (0–255) where nothing is to be rounded.
 */
export function displacePixels(
  source: Pixels | FloatPixels,
  field: LiquifyField,
  out: Uint8ClampedArray | Float32Array,
) {
  const { data, width, height } = source;
  out.set(data);
  const { left, top, right, bottom, at } = fieldReader(field, width, height);
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const from = at(x, y);
      if (!from) continue;
      const [sx, sy] = from;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(width - 1, x0 + 1);
      const y1 = Math.min(height - 1, y0 + 1);
      const u = sx - x0;
      const v = sy - y0;
      const corners = [
        [(y0 * width + x0) * 4, (1 - u) * (1 - v)],
        [(y0 * width + x1) * 4, u * (1 - v)],
        [(y1 * width + x0) * 4, (1 - u) * v],
        [(y1 * width + x1) * 4, u * v],
      ];
      let r0 = 0;
      let g0 = 0;
      let b0 = 0;
      let a0 = 0;
      for (const [i, w] of corners) {
        const a = data[i + 3] * w;
        r0 += data[i] * a;
        g0 += data[i + 1] * a;
        b0 += data[i + 2] * a;
        a0 += a;
      }
      const o = (y * width + x) * 4;
      if (a0 > 0) {
        out[o] = r0 / a0;
        out[o + 1] = g0 / a0;
        out[o + 2] = b0 / a0;
      }
      out[o + 3] = a0;
    }
  }
}
