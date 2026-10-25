import { renderEngine } from '@photo/engine';

import { canvasToBlob } from '../../../shared/lib/image';

/*
 * Picture files the browser can't decode open as PNG: TIFF (Photoshop's
 * and Lightroom's hand-over format) and OpenEXR (32-bit and HDR work). The
 * engine reads them at their own depth (`renderEngine.decodePicture`: the
 * render worker, its Deflate pieces inflated by the file workers, never on
 * this thread), their colors brought into the working space. Until the
 * 32-bit engine (docs/high-bit-pipeline.md, P7) the photo is that picture
 * in 8 bits; the bits the file had go with it (`bits`), and the file
 * itself stays the photo's origin, where the 32-bit engine reads it again.
 */

const TIFF_TYPES = ['image/tiff', 'image/tif', 'image/x-tiff'];

/** OpenEXR's types; systems often give none, so its name says. */
const EXR_TYPES = ['image/x-exr', 'image/aces'];

export function isTiff(file: File): boolean {
  return TIFF_TYPES.includes(file.type) || /\.tiff?$/i.test(file.name);
}

export function isExr(file: File): boolean {
  return EXR_TYPES.includes(file.type) || /\.exr$/i.test(file.name);
}

/** A picture file the engine decodes, not the browser. */
export const isDecodedHere = (file: File) => isTiff(file) || isExr(file);

/**
 * A file the engine decoded, as the PNG the photo opens with, the bits a
 * sample it had, and what of it did not come in (an OpenEXR's other parts).
 */
export async function decodedToPng(file: Blob): Promise<{
  blob: Blob;
  bits: number;
  skipped?: string[];
  original?: undefined;
}> {
  const image = await renderEngine.decodePicture(file);
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas to read the picture onto.');
  // The bytes were handed over: drawn as they are, not copied.
  context.putImageData(
    new ImageData(image.data, image.width, image.height),
    0,
    0,
  );
  return {
    blob: await canvasToBlob(canvas, 'image/png'),
    bits: image.bits,
    ...(image.skipped ? { skipped: image.skipped } : {}),
  };
}
