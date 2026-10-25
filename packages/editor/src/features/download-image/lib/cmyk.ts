import {
  encodeCmykTiff,
  pdfxFor,
  renderEngine,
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

/** The photo's output: its file and how wide it is. */
type Output = { blob: Blob; width: number };

/**
 * The finished image as the press's ink, and how much `saveFor` scaled
 * it: read at its own depth and separated on the GPU in floats by the
 * render worker (`renderEngine.separate`). `flat` lays it on white
 * first, for files that keep nothing see-through.
 */
async function separated(
  photo: Photo,
  output: Output,
  saveFor: SaveFor,
  flat = false,
) {
  const png = await fileFor(photo, output.blob, saveFor, 'image/png');
  const ink = await renderEngine.separate(png, photo.layout?.color, flat);
  return { ...ink, scale: ink.width / output.width };
}

export async function cmykFile(
  photo: Photo,
  output: Output,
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
  output: Output,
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
