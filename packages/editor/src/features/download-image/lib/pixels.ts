import type { Size } from '@photo/engine';

/** A PNG the worker drew as RGBA bytes, unpremultiplied, on a picture of `size`. */
export async function pixelsOf(blob: Blob, size: Size, at = { x: 0, y: 0 }) {
  const bitmap = await createImageBitmap(blob, {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  context.drawImage(bitmap, at.x, at.y);
  bitmap.close();
  return context.getImageData(0, 0, size.width, size.height);
}
