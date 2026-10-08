import { createCanvas } from '../canvas';

/*
 * Worker only. The picture at the bottom of a vector file, looked at once
 * for every format: all one color (a blank canvas) is written as that
 * color; otherwise the picture, as JPEG when it is opaque and not from a
 * PNG (a photo stays a photo), else lossless.
 */

export type BasePicture =
  /** All one color: its red, green, blue and alpha, 0–255. */
  | { type: 'color'; rgba: [number, number, number, number] }
  | {
      type: 'picture';
      canvas: OffscreenCanvas;
      data: ImageData;
      opaque: boolean;
      /** Written as JPEG (opaque, not from a PNG). */
      jpeg: boolean;
    };

/** The bottom picture `bitmap`, from a source of `sourceType`. */
export function basePicture(
  bitmap: ImageBitmap,
  sourceType: string,
): BasePicture {
  const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
  context.drawImage(bitmap, 0, 0);
  const data = context.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = new Uint32Array(data.data.buffer);
  const first = pixels[0];
  let uniform = true;
  let opaque = true;
  for (let index = 0; index < data.data.length; index += 4) {
    if (data.data[index + 3] < 255) opaque = false;
    if (uniform && pixels[index / 4] !== first) uniform = false;
    if (!uniform && !opaque) break;
  }
  if (uniform) {
    const [r, g, b, a] = data.data;
    return { type: 'color', rgba: [r, g, b, a] };
  }
  return {
    type: 'picture',
    canvas,
    data,
    opaque,
    jpeg: opaque && sourceType !== 'image/png',
  };
}
