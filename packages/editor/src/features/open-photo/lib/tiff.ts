import { decodeTiff } from '@photo/engine';

import { canvasToBlob } from '../../../shared/lib/image';

/*
 * TIFF files (Photoshop's and Lightroom's hand-over format) open as PNG:
 * the engine reads them (`decodeTiff`, Deflate through the browser's own
 * DecompressionStream), the pixels kept exactly.
 */

const TIFF_TYPES = ['image/tiff', 'image/tif', 'image/x-tiff'];

export function isTiff(file: File): boolean {
  return TIFF_TYPES.includes(file.type) || /\.tiff?$/i.test(file.name);
}

const inflate = async (bytes: Uint8Array) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes as BlobPart])
        .stream()
        .pipeThrough(new DecompressionStream('deflate')),
    ).arrayBuffer(),
  );

export async function tiffToPng(
  file: Blob,
): Promise<{ blob: Blob; original?: undefined }> {
  const image = await decodeTiff(
    new Uint8Array(await file.arrayBuffer()),
    inflate,
  );
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas to read the TIFF onto.');
  const pixels = context.createImageData(image.width, image.height);
  pixels.data.set(image.data);
  context.putImageData(pixels, 0, 0);
  return { blob: await canvasToBlob(canvas, 'image/png') };
}
