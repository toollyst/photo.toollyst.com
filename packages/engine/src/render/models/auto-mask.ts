// Worker only. Strokes that reach only what is like the color under the
// brush (`Stroke.autoMask`): Lightroom's Auto Mask, Photoshop's Background
// Eraser and Color Replacement.

import { likeReach } from '../../brush/like';
import type { Painted } from '../../brush/paint';
import { autoMaskWeights, type PixelBox } from '../../core/area/auto-mask';
import type { Pixels } from '../../core/color/palette';
import type { Size, Stroke } from '../../core/types';
import { letGoOf } from '../cache';
import { createCanvas, stacked } from '../canvas';
import { paintStrokes } from '../mask/mask-shapes';
import { pictureKey, samePixels } from '../strokes/stroke-cache';

/** A picture's pixels, read once when a stroke first asks. */
function lazyPixels(
  picture: CanvasImageSource & { width: number; height: number },
) {
  let read: Pixels | null = null;
  return (): Pixels => {
    if (!read) {
      const [, context] = createCanvas(picture.width, picture.height);
      context.drawImage(picture, 0, 0);
      const { width, height } = picture;
      read = {
        width,
        height,
        data: context.getImageData(0, 0, width, height).data,
      };
    }
    return read;
  };
}

const CORNER = { x: 0, y: 0 };

/** The pixels of the picture each stroke looks at, each picture's read once. */
export function pixelsSeen(picture: (stroke: Stroke) => ImageBitmap) {
  const read = new Map<ImageBitmap, () => Pixels>();
  return (stroke: Stroke): Pixels => {
    const seen = picture(stroke);
    const pixels = read.get(seen) ?? lazyPixels(seen);
    read.set(seen, pixels);
    return pixels();
  };
}

/** What the strokes of a mask look at besides the `picture` they are painted on. */
export type StrokesSee = {
  /** What the layer draws, by itself. */
  own?: ImageBitmap | null;
  /** That, where it is still to be drawn: closed after. */
  alone?: () => Promise<ImageBitmap | null>;
  /** What is under the picture, where that is a layer's own. */
  below?: ImageBitmap | null;
};

/** Runs `use` with the picture each stroke with an auto mask looks at (`Stroke.autoMaskUnder`). */
export async function strokesSeeing<T>(
  strokes: readonly Stroke[],
  picture: ImageBitmap,
  { own, alone, below }: StrokesSee,
  use: (seen: (stroke: Stroke) => ImageBitmap) => Promise<T>,
): Promise<T> {
  const looks = strokes.filter(({ autoMask }) => autoMask !== undefined);
  const made: ImageBitmap[] = [];
  let [layer, under] = [own ?? picture, picture];
  if (!own && alone && looks.some((stroke) => !stroke.autoMaskUnder)) {
    const drawn = await alone();
    if (drawn) made.push(drawn);
    layer = drawn ?? layer;
  }
  if (below && looks.some((stroke) => stroke.autoMaskUnder)) {
    under = stacked(below, picture);
    samePixels(under, `${pictureKey(below)} under ${pictureKey(picture)}`);
    made.push(under);
  }
  try {
    return await use(({ autoMaskUnder }) => (autoMaskUnder ? under : layer));
  } finally {
    for (const each of made) letGoOf(each);
  }
}

const inPixels = (
  stroke: Stroke,
  width: number,
  height: number,
  { x, y } = CORNER,
) => stroke.points.map((n, i) => (i % 2 ? n * height + y : n * width + x));

/**
 * The part of the picture a plain stroke with an auto mask covers, and how
 * far it reaches round its points; null when none. On a view, the picture's
 * corner is `at` there, and the box is what of it is in `seen`.
 */
export function autoStrokeBox(
  stroke: Stroke,
  width: number,
  height: number,
  at = CORNER,
  seen: Size = { width, height },
): { box: PixelBox; reach: number } | null {
  const size = (stroke.size / 100) * Math.min(width, height);
  const reach = Math.ceil((size / 2) * (1 + (stroke.soft ?? 0) / 100) + 2);
  const points = inPixels(stroke, width, height, at);
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  const x = Math.max(0, Math.floor(Math.min(...xs) - reach));
  const y = Math.max(0, Math.floor(Math.min(...ys) - reach));
  const box: PixelBox = {
    x,
    y,
    width: Math.min(seen.width, Math.ceil(Math.max(...xs) + reach)) - x,
    height: Math.min(seen.height, Math.ceil(Math.max(...ys) + reach)) - y,
  };
  if (box.width <= 0 || box.height <= 0) return null;
  return { box, reach };
}

/**
 * A plain stroke with an auto mask drawn on `own` (its corner the box's,
 * drawing in the picture's pixels), as `paintStrokes` draws it, in
 * `color` (its own by default), then kept only where `picture` is like
 * the color under it.
 */
export function drawAutoStroke(
  own: OffscreenCanvasRenderingContext2D,
  { box, reach }: { box: PixelBox; reach: number },
  stroke: Stroke,
  width: number,
  height: number,
  picture: Pixels,
  color = stroke.color,
) {
  const weights = autoMaskWeights(
    picture,
    box,
    inPixels(stroke, width, height),
    reach,
    stroke.autoMask,
    stroke.sampleOnce,
    stroke.contiguous,
  );
  drawWeighed(
    own,
    box,
    { ...stroke, color },
    width,
    height,
    (x, y) => weights[y * box.width + x],
  );
}

/** A plain stroke drawn on `own` as `paintStrokes` draws it, and kept as much as `weight` says of each pixel of `own`. */
export function drawWeighed(
  own: OffscreenCanvasRenderingContext2D,
  box: Size,
  stroke: Stroke,
  width: number,
  height: number,
  weight: (x: number, y: number) => number,
  /** As `paintStrokes`' own. */
  boxed = false,
) {
  // How much of what is under it it takes is whoever lays it on's.
  const whole = { ...stroke, erase: false, cover: undefined };
  paintStrokes(own, [whole], width, height, { boxed });
  const image = own.getImageData(0, 0, box.width, box.height);
  for (let y = 0, k = 3; y < box.height; y++) {
    for (let x = 0; x < box.width; x++, k += 4) {
      if (image.data[k]) image.data[k] *= weight(x, y);
    }
  }
  own.putImageData(image, 0, 0);
}

/** Lays a stroke drawn by itself, its corner at `box`'s: an erasing one takes away what it covers. */
export function layWeighed(
  context: OffscreenCanvasRenderingContext2D,
  drawn: OffscreenCanvas,
  { x, y }: { x: number; y: number },
  { erase, cover = 100 }: Stroke,
) {
  context.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  context.globalAlpha = cover / 100;
  context.drawImage(drawn, x, y);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

/**
 * A plain stroke (a line, as `paintStrokes` draws it) laid on `context`
 * only where `picture` is like the color under it; an erasing one takes
 * away only there.
 */
export function paintAutoStroke(
  context: OffscreenCanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number,
  picture: Pixels,
) {
  const part = autoStrokeBox(stroke, width, height);
  if (!part) return;
  const { box } = part;
  const [canvas, own] = createCanvas(box.width, box.height);
  own.translate(-box.x, -box.y);
  drawAutoStroke(own, part, stroke, width, height, picture);
  layWeighed(context, canvas, box, stroke);
}

/** A brush stroke's paint (premultiplied) kept only where `picture` is like the color under it. */
export function weighPainted(
  painted: Painted,
  stroke: Stroke,
  width: number,
  height: number,
  picture: Pixels,
) {
  const reach = likeReach(stroke, Math.min(width, height));
  const weights = autoMaskWeights(
    picture,
    painted,
    inPixels(stroke, width, height),
    reach,
    stroke.autoMask,
    stroke.sampleOnce,
    stroke.contiguous,
  );
  for (let k = 0; k < weights.length; k++) {
    for (let c = 0; c < 4; c++) painted.data[k * 4 + c] *= weights[k];
  }
}

/**
 * Brush-mask strokes on `context`: plain ones together, those with an
 * auto mask each against the `picture` it looks at.
 */
export function paintMaskStrokes(
  context: OffscreenCanvasRenderingContext2D,
  strokes: Stroke[],
  width: number,
  height: number,
  picture: (stroke: Stroke) => Pixels,
  /** Each soft stroke is worked out only where it is (`paintStrokes`). */
  boxed = false,
) {
  let run: Stroke[] = [];
  for (const stroke of strokes) {
    if (stroke.autoMask === undefined) {
      run.push(stroke);
      continue;
    }
    if (run.length) paintStrokes(context, run, width, height, { boxed });
    run = [];
    paintAutoStroke(context, stroke, width, height, picture(stroke));
  }
  if (run.length) paintStrokes(context, run, width, height, { boxed });
}
