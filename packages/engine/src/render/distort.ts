import { pictureMap, warpCells } from '../core/place/placement';
import type { Placement, Size } from '../core/types';
import { createCanvas } from './canvas';
import {
  drawMesh,
  mipLevels,
  type Pixels,
  premultiply,
  unpremultiply,
} from './resample';

/** Worker only. Pixels of the image per triangle side of the mesh, about. */
const CELL = 12;

/** Where a map lays a picture's grid on an image: its points, and the part of the image it covers. */
export type Grid = {
  points: Float64Array;
  cells: number;
  /** How long the longest side it lands on is, about, in pixels. */
  longest: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

/**
 * The mesh `map` lays on an image `image` big, at least `least` cells a
 * side, finer as it lands larger; its points moved to the part of the
 * image it covers (a pixel more for the softened edge). Null when it lands
 * off the image.
 */
export function meshGrid(
  map: (s: number, t: number) => [number, number],
  image: Size,
  least: number,
): Grid | null {
  // How large it lands decides how fine the mesh is.
  let longest = 0;
  const probe = 8;
  for (let j = 0; j <= probe; j++) {
    for (let i = 0; i < probe; i++) {
      const [x0, y0] = map(i / probe, j / probe);
      const [x1, y1] = map((i + 1) / probe, j / probe);
      const [x2, y2] = map(j / probe, i / probe);
      const [x3, y3] = map(j / probe, (i + 1) / probe);
      longest = Math.max(
        longest,
        Math.hypot(x1 - x0, y1 - y0) * probe,
        Math.hypot(x3 - x2, y3 - y2) * probe,
      );
    }
  }
  const cells = Math.max(least, Math.min(128, Math.ceil(longest / CELL)));
  const points = new Float64Array((cells + 1) * (cells + 1) * 2);
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (let j = 0, k = 0; j <= cells; j++) {
    for (let i = 0; i <= cells; i++, k += 2) {
      const [x, y] = map(i / cells, j / cells);
      points[k] = x;
      points[k + 1] = y;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  // Only where it lands on the canvas, a pixel more for the softened edge.
  const x0 = Math.max(0, Math.floor(left) - 1);
  const y0 = Math.max(0, Math.floor(top) - 1);
  const x1 = Math.min(image.width, Math.ceil(right) + 1);
  const y1 = Math.min(image.height, Math.ceil(bottom) + 1);
  if (x1 <= x0 || y1 <= y0) return null;
  for (let k = 0; k < points.length; k += 2) {
    points[k] -= x0;
    points[k + 1] -= y0;
  }
  return { points, cells, longest, x0, y0, x1, y1 };
}

/** A picture (as `mipLevels`) through a grid, as unpremultiplied pixels of the part it covers. */
function meshPixels(levels: Pixels[], grid: Grid): ImageData {
  const width = grid.x1 - grid.x0;
  const height = grid.y1 - grid.y0;
  const out = new ImageData(width, height);
  drawMesh(
    levels,
    { data: out.data, width, height },
    grid.points,
    grid.cells,
    grid.cells,
  );
  unpremultiply(out.data);
  return out;
}

/** A picture's pixels, premultiplied, and its halves: what a mesh reads. */
export function pictureLevels(
  picture: CanvasImageSource & { width: number; height: number },
  width = picture.width,
  height = picture.height,
): Pixels[] {
  const [, read] = createCanvas(width, height);
  read.drawImage(picture, 0, 0, width, height);
  const pixels = read.getImageData(0, 0, width, height);
  return mipLevels(
    premultiply({
      data: pixels.data,
      width: pixels.width,
      height: pixels.height,
    }),
  );
}

/**
 * A picture drawn bent by its box's corners and warp (`pictureMap`) on a
 * clear canvas of `image`'s size. The whole picture fills the box: a bent
 * picture has no fit of its own.
 */
export function drawDistorted(
  picture: CanvasImageSource & { width: number; height: number },
  placement: Placement,
  image: Size,
): OffscreenCanvas {
  return drawMapped(
    picture,
    pictureMap(placement, image),
    image,
    placement.warp ? warpCells(placement.warp) : 4,
  );
}

/**
 * A picture drawn through `map` (a point of it, 0–1 across and down, to
 * pixels of `image`) on a clear canvas of `image`'s size, in a mesh of at
 * least `least` cells a side, finer as it lands larger.
 */
export function drawMapped(
  picture: CanvasImageSource & { width: number; height: number },
  map: (s: number, t: number) => [number, number],
  image: Size,
  least = 16,
): OffscreenCanvas {
  const [canvas, context] = createCanvas(image.width, image.height);
  const grid = meshGrid(map, image, least);
  if (!grid) return canvas;
  // A picture much larger than it lands is shrunk first, smoothly.
  const reach = Math.max(1, grid.longest) * 2;
  const shrink = Math.min(1, reach / Math.max(picture.width, picture.height));
  const levels = pictureLevels(
    picture,
    Math.max(1, Math.round(picture.width * shrink)),
    Math.max(1, Math.round(picture.height * shrink)),
  );
  context.putImageData(meshPixels(levels, grid), grid.x0, grid.y0);
  return canvas;
}

/** The least cells a side of the mesh a brush's artwork is bent through (`layMapped`). */
export const BENT_LEAST = 8;

/**
 * A picture (as `pictureLevels`, read once for many) laid through `map` on
 * `context` (in its pixels, whatever its transform), over what is there:
 * the tiles of a brush's artwork, each bent along its stretch of a line.
 */
export function layMapped(
  context: OffscreenCanvasRenderingContext2D,
  levels: Pixels[],
  map: (s: number, t: number) => [number, number],
  least = BENT_LEAST,
) {
  const { width, height } = context.canvas;
  const grid = meshGrid(map, { width, height }, least);
  if (!grid) return;
  const out = meshPixels(levels, grid);
  const [part, partContext] = createCanvas(out.width, out.height);
  partContext.putImageData(out, 0, 0);
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.drawImage(part, grid.x0, grid.y0);
  context.restore();
}
