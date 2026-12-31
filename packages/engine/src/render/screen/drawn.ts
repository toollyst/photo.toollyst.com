import type { Size } from '../../core/types';
import { createCanvas } from '../canvas';
import { drawnBoxOf } from '../gpu/bounds';
import type { Picture } from '../gpu/picture';
import { ditheredCanvasOf } from '../gpu/readout';

/*
 * Pixels cut to where something is drawn on them: baked layers and a vector
 * file's see-through pictures. `cutToDrawn` and the cut pictures are
 * worker only; `drawnBox` and `grownBox` are plain arithmetic.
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
 * The box around every pixel of `data` (RGBA, `width` × `height`, bytes or
 * floats) that is not fully clear; null when none is. A box under `least` (a share of each
 * side, 0–1) grows to it around what is drawn, staying inside the picture.
 */
export function drawnBox(
  data: ArrayLike<number>,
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
  return grownBox(
    { x: left, y: top, width: right - left + 1, height: bottom - top + 1 },
    { width, height },
    least,
  );
}

/**
 * `box` grown to at least `least` (a share of each side, 0–1) of the
 * `frame` it lies in, around itself, staying inside the frame: the
 * smallest cut `drawnBox` makes, also round a box found on the GPU
 * (`gpu/bounds.ts`'s `drawnBoxOf`).
 */
export function grownBox(box: DrawnBox, frame: Size, least: number): DrawnBox {
  const [x, width] = atLeast(
    box.x,
    box.width,
    Math.ceil(frame.width * least),
    frame.width,
  );
  const [y, height] = atLeast(
    box.y,
    box.height,
    Math.ceil(frame.height * least),
    frame.height,
  );
  return { x, y, width, height };
}

/**
 * A see-through picture cut to where it draws, in 8 bits, as a vector
 * file places it: on a canvas of its own (an SVG's PNG), its levels (a
 * PDF's planes), and its box in the picture.
 */
export type CutPicture = {
  canvas: OffscreenCanvas;
  data(): ImageData;
  box: DrawnBox;
};

/** `cutToDrawn` as a vector file places it; null when nothing is drawn. */
export function cutPictureOf(bitmap: ImageBitmap): CutPicture | null {
  const cut = cutToDrawn(bitmap);
  if (!cut) return null;
  const { canvas, context, box } = cut;
  return {
    canvas,
    data: () => context.getImageData(0, 0, box.width, box.height),
    box,
  };
}

/**
 * `cutPictureOf` for the GPU engine's picture: the box found on the GPU
 * (alpha above 0, `drawnBoxOf`), only that box read back, dithered to 8
 * bits. `picture` is left to the caller.
 */
export async function cutPictureOfPicture(
  device: GPUDevice,
  picture: Picture,
): Promise<CutPicture | null> {
  const box = await drawnBoxOf(device, picture);
  if (!box) return null;
  const { canvas, data } = await ditheredCanvasOf(device, picture, box);
  return { canvas, data: () => data, box };
}

/** Where something is drawn on a picture, and the picture's size. */
export type DrawnOn = { box: DrawnBox | null; size: Size };

export function drawnOn(bitmap: ImageBitmap): DrawnOn {
  const { width, height } = bitmap;
  const [, context] = createCanvas(width, height);
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  return { box: drawnBox(data, width, height), size: { width, height } };
}

/**
 * The pixels cut to what is drawn on them (see `drawnBox`), on a canvas of
 * their own, with the box and the size of the picture they were cut from;
 * null when nothing is drawn.
 */
export function cutToDrawn(bitmap: ImageBitmap, least = 0) {
  const { width, height } = bitmap;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  const box = drawnBox(data, width, height, least);
  if (!box) return null;
  const [cut, cutContext] = createCanvas(box.width, box.height);
  cutContext.drawImage(canvas, -box.x, -box.y);
  const frame: Size = { width, height };
  return { canvas: cut, context: cutContext, box, frame };
}
