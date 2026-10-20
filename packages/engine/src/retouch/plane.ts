import {
  applyHomography,
  type Homography,
  invertHomography,
  isConvexQuad,
  squareToQuad,
} from '../core/placement';
import type { Line, Stroke } from '../core/types';
import { blankPixels, clipBox, type PixelBox, type Pixels } from './pixels';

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
  const map = planeHomography(plane, width, height);
  const back = map && invertHomography(map);
  if (!map || !back) return null;
  const [fu, fv] = applyHomography(
    back,
    stroke.from.x * width,
    stroke.from.y * height,
  );
  const [su, sv] = applyHomography(
    back,
    stroke.points[0] * width,
    stroke.points[1] * height,
  );
  const du = fu - su;
  const dv = fv - sv;
  const out = new Float64Array(box.width * box.height * 2);
  for (let y = 0; y < box.height; y++) {
    for (let x = 0; x < box.width; x++) {
      const [u, v] = applyHomography(back, box.x + x + 0.5, box.y + y + 0.5);
      const [px, py] = applyHomography(map, u + du, v + dv);
      const i = (y * box.width + x) * 2;
      out[i] = px;
      out[i + 1] = py;
    }
  }
  return out;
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
 * Clear past the picture's edges.
 */
export function readAt(
  picture: Pixels,
  from: PixelBox,
  sources: Float64Array,
  size: { width: number; height: number },
): Pixels {
  const out = blankPixels(size.width, size.height);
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
