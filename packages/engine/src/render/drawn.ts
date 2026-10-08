import type { Size } from '../core/types';
import { createCanvas } from './canvas';

/*
 * Pixels cut to where something is drawn on them: baked layers and an SVG's
 * see-through pictures. `cropToDrawn` is worker only; `drawnBox` is plain
 * arithmetic on RGBA bytes.
 */

/** A box in pixels of the picture it was cut from. */
export type DrawnBox = { x: number; y: number; width: number; height: number };

/** Grows a cut `[from, from + size)` to at least `least`, inside `[0, total)`. */
function atLeast(from: number, size: number, least: number, total: number) {
  if (size >= least) return [from, size];
  const grown = Math.min(total, least);
  const start = Math.max(
    0,
    Math.min(from - Math.floor((grown - size) / 2), total - grown),
  );
  return [start, grown];
}

/**
 * The box around every pixel of `data` (RGBA, `width` × `height`) that is
 * not fully clear; null when none is. A box under `least` (a share of each
 * side, 0–1) grows to it around what is drawn, staying inside the picture.
 */
export function drawnBox(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  least = 0,
): DrawnBox | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4 + 3] === 0) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right < 0) return null;
  const [x, w] = atLeast(
    left,
    right - left + 1,
    Math.ceil(width * least),
    width,
  );
  const [y, h] = atLeast(
    top,
    bottom - top + 1,
    Math.ceil(height * least),
    height,
  );
  return { x, y, width: w, height: h };
}

/**
 * The pixels cut to what is drawn on them (see `drawnBox`), as a PNG, with
 * the box and the size of the picture it was cut from; null when nothing is
 * drawn.
 */
export async function cropToDrawn(
  bitmap: ImageBitmap,
  least = 0,
): Promise<{ png: Blob; box: DrawnBox; frame: Size } | null> {
  const { width, height } = bitmap;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  const box = drawnBox(data, width, height, least);
  if (!box) return null;
  const [cut, cutContext] = createCanvas(box.width, box.height);
  cutContext.drawImage(canvas, -box.x, -box.y);
  return {
    png: await cut.convertToBlob({ type: 'image/png' }),
    box,
    frame: { width, height },
  };
}
