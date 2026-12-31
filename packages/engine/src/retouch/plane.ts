import {
  applyHomography,
  type Homography,
  invertHomography,
  isConvexQuad,
  squareToQuad,
} from '../core/place/placement';
import type { Line, Stroke } from '../core/types';
import {
  type BoxValues,
  clipBox,
  type LevelPixels,
  type PixelBox,
  type Pixels,
} from './pixels';

/*
 * Photoshop's Vanishing Point for the copying retouch layers: a plane, four
 * corners on the picture, along which a stroke's source moves. A copy from
 * farther down a wall comes in smaller and slanted as the wall is where it
 * lands. Pure, on plain RGBA arrays.
 */

/** A plane as the layers keep it: its top edge and its bottom edge, left to right. */
export type PlaneEdges = { top: Line; bottom: Line };

const FLAT_TOP: Line = { x1: 0, y1: 0, x2: 1, y2: 0 };
const FLAT_BOTTOM: Line = { x1: 0, y1: 1, x2: 1, y2: 1 };

/** The plane a layer has when none is drawn: the picture itself, face on. */
export const FLAT_PLANE: PlaneEdges = { top: FLAT_TOP, bottom: FLAT_BOTTOM };

const sameLine = (a: Line, b: Line) =>
  a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2;

/**
 * A plane from its four corners (x, y each, 0–1 of the picture): top left,
 * top right, bottom right, bottom left. Null unless they make a quad that
 * bulges out on every side.
 */
export function planeFromCorners(
  corners: readonly number[],
): PlaneEdges | null {
  if (corners.length !== 8 || !isConvexQuad(corners)) return null;
  const [x1, y1, x2, y2, x3, y3, x4, y4] = corners;
  return {
    top: { x1, y1, x2, y2 },
    bottom: { x1: x4, y1: y4, x2: x3, y2: y3 },
  };
}

/** Whether the plane is the picture itself (the copy is a plain shift). */
export const isFlatPlane = (plane: PlaneEdges) =>
  sameLine(plane.top, FLAT_TOP) && sameLine(plane.bottom, FLAT_BOTTOM);

/** The map from the plane's unit square to a width × height picture's pixels. */
export function planeHomography(
  plane: PlaneEdges,
  width: number,
  height: number,
): Homography | null {
  const { top, bottom } = plane;
  return squareToQuad([
    top.x1 * width,
    top.y1 * height,
    top.x2 * width,
    top.y2 * height,
    bottom.x2 * width,
    bottom.y2 * height,
    bottom.x1 * width,
    bottom.y1 * height,
  ]);
}

/** A point of the picture, in pixels. */
export type PixelPoint = [number, number];

/** A step along a plane: a point's place on it (`back`) moved by (`du`, `dv`), back on the picture (`map`). */
type PlaneStep = { map: Homography; back: Homography; du: number; dv: number };

/** Where a point of the picture comes from; one along a plane says its step, for whole rows of points. */
export type Mover = ((point: PixelPoint) => PixelPoint) & { step?: PlaneStep };

/**
 * Along the plane, from `to` back to `from` (pixels): where any point
 * comes from when what is at `from` goes to `to`. Its place on the plane
 * moves by the same step, so it comes from farther or nearer, bigger or
 * smaller, as the plane is there. Null for a plane that can't be seen.
 */
export function planeMover(
  plane: PlaneEdges,
  from: PixelPoint,
  to: PixelPoint,
  width: number,
  height: number,
): Mover | null {
  const map = planeHomography(plane, width, height);
  const back = map && invertHomography(map);
  if (!map || !back) return null;
  const [fu, fv] = applyHomography(back, from[0], from[1]);
  const [tu, tv] = applyHomography(back, to[0], to[1]);
  const du = fu - tu;
  const dv = fv - tv;
  const mover = ([x, y]: PixelPoint) => {
    const [u, v] = applyHomography(back, x, y);
    return applyHomography(map, u + du, v + dv);
  };
  return Object.assign(mover, { step: { map, back, du, dv } });
}

/**
 * Where the pixels of a row, from (`x`, `y`) on, come from, into `out`
 * (x, y each): `mover` at each pixel's center. A plane's own step is
 * worked out here as `applyHomography` does, to the bit, with no array
 * made for each pixel: a second and a half of them at 24 MP.
 */
function rowSources(mover: Mover, x: number, y: number, out: Float64Array) {
  const py = y + 0.5;
  if (!mover.step) {
    for (let i = 0; i < out.length; i += 2) {
      const [sx, sy] = mover([x + i / 2 + 0.5, py]);
      out[i] = sx;
      out[i + 1] = sy;
    }
    return;
  }
  const { map: m, back: b, du, dv } = mover.step;
  for (let i = 0; i < out.length; i += 2) {
    const px = x + i / 2 + 0.5;
    const bw = b[6] * px + b[7] * py + b[8];
    const bk = Math.abs(bw) < 1e-12 ? 1e12 : 1 / bw;
    const u = (b[0] * px + b[1] * py + b[2]) * bk + du;
    const v = (b[3] * px + b[4] * py + b[5]) * bk + dv;
    const mw = m[6] * u + m[7] * v + m[8];
    const mk = Math.abs(mw) < 1e-12 ? 1e12 : 1 / mw;
    out[i] = (m[0] * u + m[1] * v + m[2]) * mk;
    out[i + 1] = (m[3] * u + m[4] * v + m[5]) * mk;
  }
}

/** Where each pixel in `box` comes from, by `mover`: pixel centers, x, y each. */
export function sourcesIn(box: PixelBox, mover: Mover): Float64Array {
  const row = box.width * 2;
  const out = new Float64Array(row * box.height);
  for (let y = 0; y < box.height; y++) {
    rowSources(mover, box.x, box.y + y, out.subarray(y * row, (y + 1) * row));
  }
  return out;
}

/**
 * Where each pixel in `box` reads from, for a stroke on the plane: the
 * pixel's place on the plane, moved along it as far as the stroke's source
 * is from its first point, back on the picture. Pixel centers; null for a
 * stroke without a source or a plane that can't be seen.
 */
export function planeSources(
  stroke: Stroke,
  plane: PlaneEdges,
  box: PixelBox,
  width: number,
  height: number,
): Float64Array | null {
  if (!stroke.from || stroke.points.length < 2) return null;
  const mover = planeMover(
    plane,
    [stroke.from.x * width, stroke.from.y * height],
    [stroke.points[0] * width, stroke.points[1] * height],
    width,
    height,
  );
  return mover && sourcesIn(box, mover);
}

/** The pixels a list of sources reads, one more each way, inside the picture. */
export function sourcesBox(
  sources: Float64Array,
  width: number,
  height: number,
): PixelBox | null {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < sources.length; i += 2) {
    const x = sources[i];
    const y = sources[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (!(right >= left)) return null;
  const x = Math.floor(left - 1);
  const y = Math.floor(top - 1);
  return clipBox(
    {
      x,
      y,
      width: Math.ceil(right + 1) - x,
      height: Math.ceil(bottom + 1) - y,
    },
    width,
    height,
  );
}

/**
 * `picture` (the pixels of `from`) read at each source, bilinearly and
 * with straight colors weighed by their alpha, into an image `size` big.
 * Clear past the picture's edges. Bytes come back rounded; levels not.
 */
export function readAt<T extends Pixels | LevelPixels>(
  picture: T,
  from: PixelBox,
  sources: Float64Array,
  size: { width: number; height: number },
): T {
  const out = {
    width: size.width,
    height: size.height,
    data: new (picture.data.constructor as new (length: number) => T['data'])(
      size.width * size.height * 4,
    ),
  } as T;
  const { data } = picture;
  const w = picture.width;
  const h = picture.height;
  for (let i = 0, o = 0; i < sources.length; i += 2, o += 4) {
    const x = sources[i] - from.x - 0.5;
    const y = sources[i + 1] - from.y - 0.5;
    if (!(x > -1 && y > -1 && x < w && y < h)) continue;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (let k = 0; k < 4; k++) {
      const px = x0 + (k & 1);
      const py = y0 + (k >> 1);
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const weight = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
      const p = (py * w + px) * 4;
      const alpha = data[p + 3] * weight;
      r += data[p] * alpha;
      g += data[p + 1] * alpha;
      b += data[p + 2] * alpha;
      a += alpha;
    }
    if (a <= 0) continue;
    out.data[o] = r / a;
    out.data[o + 1] = g / a;
    out.data[o + 2] = b / a;
    out.data[o + 3] = a;
  }
  return out;
}

/** The middle of an alpha (0–255) in rows `width` long, the first pixel at `from`, weighed by it; null when clear. */
export function alphaMiddle(
  alpha: Uint8Array | Float32Array,
  width: number,
  from: { x: number; y: number } = { x: 0, y: 0 },
): PixelPoint | null {
  let sum = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i];
    if (!a) continue;
    sum += a;
    sx += a * (from.x + (i % width) + 0.5);
    sy += a * (from.y + Math.floor(i / width) + 0.5);
  }
  return sum ? [sx / sum, sy / sum] : null;
}

/**
 * An alpha (0–255) moved by `mover`: each pixel takes it from where it
 * comes from, read between pixels. Bytes are rounded; floats (the GPU
 * engine's mask) are not.
 */
export function movedAlpha<T extends Uint8Array | Float32Array>(
  alpha: T,
  width: number,
  height: number,
  mover: Mover,
): T {
  const whole = { x: 0, y: 0, width, height };
  return movedInto({ box: whole, values: alpha }, whole, mover);
}

/** `movedAlpha` over `to` alone, of an alpha held in its box. */
function movedInto<T extends Uint8Array | Float32Array>(
  { box, values }: BoxValues<T>,
  to: PixelBox,
  mover: Mover,
): T {
  const { width, height } = box;
  const out = new (values.constructor as new (length: number) => T)(
    to.width * to.height,
  );
  const round = values instanceof Float32Array ? (v: number) => v : Math.round;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : values[y * width + x];
  const sources = new Float64Array(to.width * 2);
  for (let y = 0; y < to.height; y++) {
    rowSources(mover, to.x, to.y + y, sources);
    for (let x = 0; x < to.width; x++) {
      const fx = sources[x * 2] - 0.5;
      const fy = sources[x * 2 + 1] - 0.5;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const left = x0 - box.x;
      const top = y0 - box.y;
      if (!(left >= -1 && top >= -1 && left < width && top < height)) continue;
      const u = fx - x0;
      const v = fy - y0;
      out[y * to.width + x] = round(
        at(left, top) * (1 - u) * (1 - v) +
          at(left + 1, top) * u * (1 - v) +
          at(left, top + 1) * (1 - u) * v +
          at(left + 1, top + 1) * u * v,
      );
    }
  }
  return out;
}

/**
 * An alpha held in its box moved along a plane (`movedAlpha`), over the
 * part of a `width` × `height` picture it can land on: the box round the
 * area's corners moved, or all of the picture when the plane's horizon
 * runs through them.
 */
export function movedAlphaIn(
  area: BoxValues<Float32Array>,
  width: number,
  height: number,
  mover: Mover,
): BoxValues<Float32Array> {
  const whole = { x: 0, y: 0, width, height };
  const reach = mover.step ? landingOf(area.box, mover.step) : whole;
  // Nothing of it on the picture: a pixel, clear.
  const box = clipBox(reach ?? whole, width, height) ?? {
    ...whole,
    width: 1,
    height: 1,
  };
  return { box, values: movedInto(area, box, mover) };
}

/** Where what is in `box`, read between pixels, lands by a step along a plane: a box; null when the horizon runs through it. */
function landingOf(box: PixelBox, step: PlaneStep): PixelBox | null {
  const { map, back, du, dv } = step;
  let side = 0;
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  // A pixel past its edges is read there too; the way back, step undone.
  for (const x of [box.x - 1, box.x + box.width + 1]) {
    for (const y of [box.y - 1, box.y + box.height + 1]) {
      const w = back[6] * x + back[7] * y + back[8];
      const u = back[0] * x + back[1] * y + back[2] - du * w;
      const v = back[3] * x + back[4] * y + back[5] - dv * w;
      const z = map[6] * u + map[7] * v + map[8] * w;
      if (!z || (side && Math.sign(z) !== side)) return null;
      side = Math.sign(z);
      const lx = (map[0] * u + map[1] * v + map[2] * w) / z;
      const ly = (map[3] * u + map[4] * v + map[5] * w) / z;
      left = Math.min(left, lx);
      top = Math.min(top, ly);
      right = Math.max(right, lx);
      bottom = Math.max(bottom, ly);
    }
  }
  if (![left, top, right, bottom].every(Number.isFinite)) return null;
  // A pixel more each way, for rounding.
  const x = Math.floor(left) - 1;
  const y = Math.floor(top) - 1;
  return {
    x,
    y,
    width: Math.ceil(right) + 1 - x,
    height: Math.ceil(bottom) + 1 - y,
  };
}
