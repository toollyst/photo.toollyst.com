import { pictureMap } from '../core/placement';
import type { Placement, Size } from '../core/types';
import { createCanvas } from './canvas';
import { drawMesh, mipLevels, premultiply, unpremultiply } from './resample';

/** Worker only. Pixels of the image per triangle side of the mesh, about. */
const CELL = 12;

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
  const [canvas, context] = createCanvas(image.width, image.height);
  const map = pictureMap(placement, image);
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
  const least = placement.warp ? 16 : 4;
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
  const x1 = Math.min(canvas.width, Math.ceil(right) + 1);
  const y1 = Math.min(canvas.height, Math.ceil(bottom) + 1);
  if (x1 <= x0 || y1 <= y0) return canvas;
  for (let k = 0; k < points.length; k += 2) {
    points[k] -= x0;
    points[k + 1] -= y0;
  }

  // A picture much larger than it lands is shrunk first, smoothly.
  const reach = Math.max(1, longest) * 2;
  const shrink = Math.min(1, reach / Math.max(picture.width, picture.height));
  const sw = Math.max(1, Math.round(picture.width * shrink));
  const sh = Math.max(1, Math.round(picture.height * shrink));
  const [source, read] = createCanvas(sw, sh);
  read.drawImage(picture, 0, 0, sw, sh);
  const pixels = read.getImageData(0, 0, source.width, source.height);
  const levels = mipLevels(
    premultiply({
      data: pixels.data,
      width: pixels.width,
      height: pixels.height,
    }),
  );

  const width = x1 - x0;
  const height = y1 - y0;
  const out = new ImageData(width, height);
  drawMesh(levels, { data: out.data, width, height }, points, cells, cells);
  unpremultiply(out.data);
  context.putImageData(out, x0, y0);
  return canvas;
}
