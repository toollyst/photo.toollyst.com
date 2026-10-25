import { renderEngine } from '@photo/engine';

import { canvasToBlob } from '../../../shared/lib/image';

/*
 * TIFF files (Photoshop's and Lightroom's hand-over format) open as PNG:
 * the engine reads them (`renderEngine.decodeTiff`: the render worker, its
 * Deflate pieces inflated by the file workers, never on this thread), the
 * pixels kept exactly.
 */

const TIFF_TYPES = ['image/tiff', 'image/tif', 'image/x-tiff'];

export function isTiff(file: File): boolean {
  return TIFF_TYPES.includes(file.type) || /\.tiff?$/i.test(file.name);
}

export async function tiffToPng(
  file: Blob,
): Promise<{ blob: Blob; original?: undefined }> {
  const image = await renderEngine.decodeTiff(file);
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas to read the TIFF onto.');
  // The bytes were handed over: drawn as they are, not copied.
  context.putImageData(
    new ImageData(image.data, image.width, image.height),
    0,
    0,
  );
  return { blob: await canvasToBlob(canvas, 'image/png') };
}
