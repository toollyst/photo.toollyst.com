import { encodeCmykTiff, separatePixels } from '@photo/engine';

import type { Photo } from '../../../entities/photo';
import { fileFor, type SaveFor } from './save-for';

/*
 * The photo for the press, as Photoshop's Mode › CMYK then Save as TIFF:
 * the finished image (lossless, at `saveFor`'s size) separated with the
 * photo's color settings (`layout.color`: its press, rendering intent and
 * black point compensation), the press's profile embedded, at its ppi.
 */
export async function cmykFile(
  photo: Photo,
  output: Blob,
  saveFor: SaveFor,
): Promise<Blob> {
  const png = await fileFor(photo, output, saveFor, 'image/png');
  const bitmap = await createImageBitmap(png, {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = context.getImageData(0, 0, width, height);
  const { ink, alpha, icc } = separatePixels(data, photo.layout?.color);
  const bytes = encodeCmykTiff(
    { ink, alpha, width, height },
    photo.layout?.ppi ?? 72,
    icc,
  );
  return new Blob([bytes as BlobPart], { type: 'image/tiff' });
}
