import {
  floatsOfBytes,
  isFloatTiff,
  readFloatTiff,
  rgbaBytesOf,
  writeFloatTiff,
} from '@photo/engine';

/*
 * Pixel files on this thread: what the render worker bakes and the assets
 * the app makes are float TIFFs (RT-129, `writeFloatTiff`); a picture the
 * person brought is a PNG, JPEG or WebP.
 */

/**
 * A pixel file's straight RGBA bytes: a float TIFF's floats rounded to
 * bytes (a mask's one sample as its alpha, over black), any other picture
 * as the browser decodes it.
 */
export async function pixelFileData(blob: Blob): Promise<ImageData> {
  if (await isFloatTiff(blob)) {
    const pixels = await readFloatTiff(blob);
    return new ImageData(rgbaBytesOf(pixels), pixels.width, pixels.height);
  }
  const bitmap = await createImageBitmap(blob, {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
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

/** Straight RGBA bytes as a pixel file an asset keeps: a float TIFF. */
export function pixelFileOf(picture: {
  width: number;
  height: number;
  data: ArrayLike<number>;
}): Promise<Blob> {
  const { width, height, data } = picture;
  return writeFloatTiff({ width, height, data: floatsOfBytes(data) });
}
