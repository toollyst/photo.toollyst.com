import {
  applyHomography,
  type Homography,
  invertHomography,
  isConvexQuad,
  squareToQuad,
} from '../core/place/placement';
import type { Line, Stroke } from '../core/types';
import {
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

/** What a crop or a turn leaves of a place, kept rounded to a millionth, is this near it. */
const ROUNDED = 1e-5;

/**
 * Whether the plane is face on, so a copy along it is a plain shift: the
 * picture itself, and what a crop, a turn or a tilt of the picture makes
 * of that. Its far edge is as long as its near one, and level with it.
 */
export const isFlatPlane = ({ top, bottom }: PlaneEdges) =>
  Math.abs(top.x2 - top.x1 - (bottom.x2 - bottom.x1)) < ROUNDED &&
  Math.abs(top.y2 - top.y1 - (bottom.y2 - bottom.y1)) < ROUNDED;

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
): ((point: PixelPoint) => PixelPoint) | null {
  const map = planeHomography(plane, width, height);
  const back = map && invertHomography(map);
  if (!map || !back) return null;
  const [fu, fv] = applyHomography(back, from[0], from[1]);
  const [tu, tv] = applyHomography(back, to[0], to[1]);
  const du = fu - tu;
  const dv = fv - tv;
  return ([x, y]) => {
    const [u, v] = applyHomography(back, x, y);
    return applyHomography(map, u + du, v + dv);
  };
}

/** Where each pixel in `box` comes from, by `mover`: pixel centers, x, y each. */
export function sourcesIn(
  box: PixelBox,
  mover: (point: PixelPoint) => PixelPoint,
): Float64Array {
  const out = new Float64Array(box.width * box.height * 2);
  for (let y = 0; y < box.height; y++) {
    for (let x = 0; x < box.width; x++) {
      const [px, py] = mover([box.x + x + 0.5, box.y + y + 0.5]);
      const i = (y * box.width + x) * 2;
      out[i] = px;
      out[i + 1] = py;
    }
  }
  return out;
}

/** Where any point of the picture reads from, for a stroke on the plane; null for one without a source, or a plane that can't be seen. */
export const strokeMover = (
  { from, points }: Pick<Stroke, 'from' | 'points'>,
  plane: PlaneEdges,
  width: number,
  height: number,
) =>
  from && points.length >= 2
    ? planeMover(
        plane,
        [from.x * width, from.y * height],
        [points[0] * width, points[1] * height],
        width,
        height,
      )
    : null;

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
  const mover = strokeMover(stroke, plane, width, height);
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

/**
 * An alpha (0–255, clear but in a box) moved by `mover`, in another box:
 * each pixel takes it from where it comes from, read between pixels. Bytes
 * are rounded; floats (the GPU engine's mask) are not.
 */
export function movedIn<T extends Uint8Array | Float32Array>(
  { alpha, box }: { alpha: T; box: PixelBox },
  to: PixelBox,
  mover: (point: PixelPoint) => PixelPoint,
): { alpha: T; box: PixelBox } {
  const { width, height } = box;
  const out = new (alpha.constructor as new (length: number) => T)(
    to.width * to.height,
  );
  const round = alpha instanceof Float32Array ? (v: number) => v : Math.round;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : alpha[y * width + x];
  for (let y = 0; y < to.height; y++) {
    for (let x = 0; x < to.width; x++) {
      const [sx, sy] = mover([to.x + x + 0.5, to.y + y + 0.5]);
      const fx = sx - 0.5 - box.x;
      const fy = sy - 0.5 - box.y;
      if (!(fx > -1 && fy > -1 && fx < width && fy < height)) continue;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const u = fx - x0;
      const v = fy - y0;
      out[y * to.width + x] = round(
        at(x0, y0) * (1 - u) * (1 - v) +
          at(x0 + 1, y0) * u * (1 - v) +
          at(x0, y0 + 1) * (1 - u) * v +
          at(x0 + 1, y0 + 1) * u * v,
      );
    }
  }
  return { alpha: out, box: to };
}

/** The same over the whole of a `width` × `height` picture. */
export function movedAlpha<T extends Uint8Array | Float32Array>(
  alpha: T,
  width: number,
  height: number,
  mover: (point: PixelPoint) => PixelPoint,
): T {
  const all = { x: 0, y: 0, width, height };
  return movedIn({ alpha, box: all }, all, mover).alpha;
}
