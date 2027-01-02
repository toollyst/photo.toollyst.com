import { isFloatTiff, renderEngine } from '@photo/engine';

/*
 * Pixel files on this thread: what the render worker bakes and the assets
 * the app makes are float TIFFs (RT-129); a picture the person brought is a
 * PNG, JPEG or WebP. A float TIFF is inflated and deflated by the engine's
 * file workers, never here: that takes seconds for a large picture
 * (RT-143).
 */

/**
 * A pixel file's straight RGBA bytes: a float TIFF's floats rounded to
 * bytes (a mask's one sample as its alpha, over black), any other picture
 * as the browser decodes it, its numbers as they are or (`managed`) from
 * its profile to sRGB.
 */
export async function pixelFileData(
  blob: Blob,
  managed = false,
): Promise<ImageData> {
  if (await isFloatTiff(blob)) {
    const pixels = await renderEngine.readPixelFile(blob);
    return new ImageData(pixels.data, pixels.width, pixels.height);
  }
  const bitmap = await createImageBitmap(blob, {
    premultiplyAlpha: 'none',
    colorSpaceConversion: managed ? 'default' : 'none',
  });
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('This device can’t draw a canvas.');
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/**
 * Straight bytes as a pixel file an asset keeps: a float TIFF, RGBA or one
 * a pixel (`samples` 1, a mask's alpha). The bytes are copied once to hand
 * over, so the caller's stay as they are.
 */
export function pixelFileOf(picture: {
  width: number;
  height: number;
  data: ArrayLike<number>;
  samples?: 1 | 4;
}): Promise<Blob> {
  const { width, height, data, samples } = picture;
  return renderEngine.writePixelFile({
    width,
    height,
    data: Uint8ClampedArray.from(data),
    samples,
  });
}
