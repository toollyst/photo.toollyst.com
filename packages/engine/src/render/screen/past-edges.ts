import { FULL_RECT, isOnPicture, overlapRect } from '../../core/place/geometry';
import { applyHomography, invertHomography } from '../../core/place/placement';
import type { Rect } from '../../core/types';
import { mapThrough } from '../../layers/canvas-map';
import type { Coloring, LayerScene, RenderContext } from '../../layers/define';
import type { PixelBox, Pixels } from '../../retouch/pixels';
import { readAt, sourcesBox, sourcesIn } from '../../retouch/plane';
import { createCanvas } from '../canvas';

/*
 * Worker only. What a copying stroke or a patch reads: the picture under
 * it, and past that picture's edges the photo as it was before it was
 * cropped (`RenderContext.uncropped`), so what was retouched stays as it
 * was when the place it was copied from is cut away. Only the box asked
 * for is read. Where there is nothing, it is clear.
 */

/** Closer than this to a whole pixel, a move is one: the photo's pixels as they are. */
const WHOLE = 1e-3;

const whole = (n: number) =>
  Math.abs(n - Math.round(n)) < WHOLE ? Math.round(n) : n;

/** Whether a box has pixels past a `width` × `height` picture's edges. */
export const reachesPast = (box: PixelBox, width: number, height: number) =>
  box.x < 0 ||
  box.y < 0 ||
  box.x + box.width > width ||
  box.y + box.height > height;

/** Reads `box` of a `width` × `height` picture (`draw` puts it at 0, 0), and what lies past its edges. */
export async function readPast(
  box: PixelBox,
  width: number,
  height: number,
  draw: (context: OffscreenCanvasRenderingContext2D) => void,
  uncropped: RenderContext['uncropped'],
  through?: Coloring,
): Promise<Pixels> {
  const [canvas, context] = createCanvas(box.width, box.height);
  if (uncropped && reachesPast(box, width, height)) {
    await drawUncropped(context, box, width, height, uncropped);
    await through?.(canvas, box);
    // Only past the edges: the picture itself may be clear in places.
    context.clearRect(-box.x, -box.y, width, height);
  }
  context.translate(-box.x, -box.y);
  draw(context);
  const { data } = context.getImageData(0, 0, box.width, box.height);
  canvas.width = 0;
  return { width: box.width, height: box.height, data };
}

/**
 * The pixels of a part (0–1) of a picture that is looked at rather than
 * changed, as they were before the photo was cropped: what a crop cut off
 * tells the same. Null when all of the part is on the picture: read there.
 * Where the uncropped photo isn't known, what of the part is on the
 * picture; all of the picture when nothing is.
 */
export async function partPixels(
  picture: ImageBitmap,
  part: Rect,
  beyond: RenderContext['beyond'],
): Promise<Pixels | null> {
  if (isOnPicture(part)) return null;
  const { width, height } = picture;
  const known =
    overlapRect(part, beyond ? boundsOf(beyond.map) : FULL_RECT) ?? FULL_RECT;
  const x = Math.round(known.x * width);
  const y = Math.round(known.y * height);
  const box = {
    x,
    y,
    width: Math.max(1, Math.round((known.x + known.width) * width) - x),
    height: Math.max(1, Math.round((known.y + known.height) * height) - y),
  };
  return readPast(
    box,
    width,
    height,
    (context) => context.drawImage(picture, 0, 0),
    beyond,
    beyond?.through,
  );
}

/** The box (0–1 of the cropped picture) the uncropped photo lies in, the picture's own with it. */
function boundsOf(map: LayerScene['map']): Rect {
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([x, y]) => applyHomography(map, x, y));
  const [xs, ys] = [0, 1].map((k) => corners.map((corner) => corner[k]));
  const [x, y] = [Math.min(0, ...xs), Math.min(0, ...ys)];
  return {
    x,
    y,
    width: Math.max(1, ...xs) - x,
    height: Math.max(1, ...ys) - y,
  };
}

/** Draws the uncropped photo where `box` of the cropped picture (`width` × `height`) shows it. */
const drawUncropped = (
  context: OffscreenCanvasRenderingContext2D,
  box: PixelBox,
  width: number,
  height: number,
  { map, own }: LayerScene,
) =>
  own(async (photo) => {
    // Its pixels to the cropped picture's.
    const lies = mapThrough(
      [width, 0, 0, 0, height, 0, 0, 0, 1],
      mapThrough(map, [
        ...[1 / photo.width, 0, 0],
        ...[0, 1 / photo.height, 0],
        ...[0, 0, 1],
      ]),
    ).map((n, _, all) => n / all[8]);
    const [a, c, e, b, d, f, g, h] = lies;
    if (Math.abs(g) < 1e-9 && Math.abs(h) < 1e-9) {
      context.save();
      context.imageSmoothingQuality = 'high';
      context.setTransform(a, b, c, d, whole(e - box.x), whole(f - box.y));
      context.drawImage(photo, 0, 0);
      context.restore();
      return;
    }
    // Its corners were straightened: each pixel is read where it came from.
    const back = invertHomography(lies);
    const sources =
      back && sourcesIn(box, ([x, y]) => applyHomography(back, x, y));
    const from = sources && sourcesBox(sources, photo.width, photo.height);
    if (!from) return;
    const [part, partContext] = createCanvas(from.width, from.height);
    partContext.drawImage(photo, -from.x, -from.y);
    const { data } = partContext.getImageData(0, 0, from.width, from.height);
    part.width = 0;
    const read = readAt({ ...from, data }, from, sources, box);
    const image = context.createImageData(box.width, box.height);
    image.data.set(read.data);
    context.putImageData(image, 0, 0);
  });
