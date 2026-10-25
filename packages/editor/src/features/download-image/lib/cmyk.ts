import {
  encodeCmykTiff,
  pdfxFor,
  renderEngine,
  separatePixels,
  writeCmykPdf,
} from '@photo/engine';

import type { Photo } from '../../../entities/photo';
import { fileFor, type SaveFor } from './save-for';

/*
 * The photo for the press, as Photoshop's Mode › CMYK then Save as TIFF,
 * or as Save as Photoshop PDF with the PDF/X-1a preset: the finished image
 * (lossless, at `saveFor`'s size) separated with the photo's color
 * settings (`layout.color`: its press, rendering intent and black point
 * compensation), the press's profile embedded, at its ppi.
 */

/**
 * The finished image as the press's ink, and how much `saveFor` scaled
 * it. `flat` lays it on white first, for files that keep nothing
 * see-through.
 */
async function separated(
  photo: Photo,
  output: Blob,
  saveFor: SaveFor,
  flat = false,
) {
  const png = await fileFor(photo, output, saveFor, 'image/png');
  const bitmap = await createImageBitmap(png, {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const { width, height } = bitmap;
  let scale = 1;
  if (saveFor !== 'original') {
    const full = await createImageBitmap(output);
    scale = width / full.width;
    full.close();
  }
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  if (flat) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = context.getImageData(0, 0, width, height);
  return {
    ...separatePixels(data, photo.layout?.color),
    width,
    height,
    scale,
  };
}

export async function cmykFile(
  photo: Photo,
  output: Blob,
  saveFor: SaveFor,
): Promise<Blob> {
  const { ink, alpha, icc, width, height } = await separated(
    photo,
    output,
    saveFor,
  );
  const bytes = encodeCmykTiff(
    { ink, alpha, width, height },
    photo.layout?.ppi ?? 72,
    icc,
  );
  return new Blob([bytes as BlobPart], { type: 'image/tiff' });
}

/**
 * The photo as PDF/X-1a:2003: flattened on white, separated, one page at
 * its ppi, trimmed the document's bleed in.
 */
export async function cmykPdfFile(
  photo: Photo,
  output: Blob,
  saveFor: SaveFor,
  title: string,
): Promise<Blob> {
  const { ink, width, height, scale } = await separated(
    photo,
    output,
    saveFor,
    true,
  );
  const bleed = (photo.layout?.bleed ?? 0) * scale;
  return writeCmykPdf(
    { ink, width, height },
    (photo.layout?.ppi ?? 72) * scale,
    pdfxFor(photo.layout?.color, title, Date.now(), {
      version: 'X-1a',
      bleed,
    }),
    // The ink deflated by the engine's file workers, never on this thread.
    renderEngine.deflate,
  );
}
