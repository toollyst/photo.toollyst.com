import type { Size } from '../core/types';
import { colorMarkup, imageMarkup } from '../svg/vectors';
import { createCanvas } from './canvas';

/*
 * Worker only. The pictures an SVG file holds: the one at the bottom, and
 * the see-through ones of layers SVG can't keep as vectors, cut to where
 * they draw.
 */

function pixelsOf(bitmap: ImageBitmap) {
  const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
  context.drawImage(bitmap, 0, 0);
  return {
    canvas,
    data: context.getImageData(0, 0, canvas.width, canvas.height),
  };
}

async function base64Of(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  const chunk = 0x8000;
  for (let at = 0; at < bytes.length; at += chunk) {
    text += String.fromCharCode(...bytes.subarray(at, at + chunk));
  }
  return btoa(text);
}

const hex = (value: number) => value.toString(16).padStart(2, '0');

/**
 * The picture under everything: a plain color when it is all one (a blank
 * canvas), else the picture, as JPEG when it is opaque and not from a PNG.
 */
export async function baseMarkup(
  bitmap: ImageBitmap,
  sourceType: string,
): Promise<string> {
  const { canvas, data } = pixelsOf(bitmap);
  const pixels = new Uint32Array(data.data.buffer);
  const first = pixels[0];
  let uniform = true;
  let opaque = true;
  for (let index = 0; index < data.data.length; index += 4) {
    if (data.data[index + 3] < 255) opaque = false;
    if (uniform && pixels[index / 4] !== first) uniform = false;
    if (!uniform && !opaque) break;
  }
  const image: Size = { width: canvas.width, height: canvas.height };
  if (uniform) {
    const [r, g, b, a] = data.data;
    return a ? colorMarkup(image, `#${hex(r)}${hex(g)}${hex(b)}`, a / 255) : '';
  }
  const type =
    opaque && sourceType !== 'image/png' ? 'image/jpeg' : 'image/png';
  const blob = await canvas.convertToBlob({ type, quality: 0.92 });
  return imageMarkup(
    { type, base64: await base64Of(blob) },
    0,
    0,
    image.width,
    image.height,
  );
}

/** A see-through picture, cut to where it draws; nothing when it draws nothing. */
export async function pictureMarkup(bitmap: ImageBitmap): Promise<string> {
  const { canvas, data } = pixelsOf(bitmap);
  const { width, height } = canvas;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data.data[(y * width + x) * 4 + 3]) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return '';
  const w = right - left + 1;
  const h = bottom - top + 1;
  const [cut, context] = createCanvas(w, h);
  context.drawImage(canvas, left, top, w, h, 0, 0, w, h);
  const blob = await cut.convertToBlob({ type: 'image/png' });
  return imageMarkup(
    { type: 'image/png', base64: await base64Of(blob) },
    left,
    top,
    w,
    h,
  );
}
