import type { Size } from '@photo/engine';
import {
  eightBit,
  maskAlpha,
  type PsdFile,
  type PsdPicture,
  type PsdPixels,
} from '@photo/engine-director';

/*
 * The pixels of a Photoshop file as PNG files, for the assets its layers
 * draw (see engine-director `psdPixels`).
 */

/** Bytes drawn at `at` on a clear picture `size`, after `background` (alpha 0–255) everywhere. */
function png(
  data: Uint8ClampedArray,
  pixels: Size,
  at: { x: number; y: number },
  size: Size,
  background = 0,
): Promise<Blob> {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  if (background) {
    context.fillStyle = `rgba(0, 0, 0, ${background / 255})`;
    context.fillRect(0, 0, size.width, size.height);
  }
  context.putImageData(
    new ImageData(new Uint8ClampedArray(data), pixels.width, pixels.height),
    at.x,
    at.y,
  );
  return canvas.convertToBlob({ type: 'image/png' });
}

/** A picture `psdPixels` listed, as a PNG file: a layer's in its box, a mask over the whole file. */
export function pictureFile(psd: PsdFile, picture: PsdPicture): Promise<Blob> {
  if (picture.kind === 'layer') {
    const { layer, box } = picture;
    const pixels = layer.imageData as PsdPixels;
    return png(
      eightBit(pixels),
      pixels,
      { x: (layer.left ?? 0) - box.x, y: (layer.top ?? 0) - box.y },
      box,
    );
  }
  const { mask } = picture;
  const pixels = mask.imageData as PsdPixels;
  return png(
    maskAlpha(pixels),
    pixels,
    { x: mask.left ?? 0, y: mask.top ?? 0 },
    { width: psd.width, height: psd.height },
    mask.defaultColor ?? 0,
  );
}

/** The file's own picture (every layer drawn together), as a PNG file. */
export function compositeFile(psd: PsdFile): Promise<Blob> | null {
  const pixels = psd.imageData;
  if (!pixels) return null;
  return png(eightBit(pixels), pixels, { x: 0, y: 0 }, pixels);
}
