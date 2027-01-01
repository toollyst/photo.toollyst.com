import {
  encodeCmykTiff,
  pdfxFor,
  renderEngine,
  type Size,
  writeCmykPdf,
} from '@photo/engine';

import { colorView, type Photo, spotPlates } from '../../../entities/photo';
import { fileFor, type SaveFor } from './save-for';

/*
 * The photo for the press, as Photoshop's Mode › CMYK then Save as TIFF,
 * or as Save as Photoshop PDF with the PDF/X-1a preset: the finished image
 * (lossless, at `saveFor`'s size) separated with the photo's color
 * settings (`layout.color`: its press, rendering intent and black point
 * compensation), the press's profile embedded, at its ppi.
 */

/**
 * The finished image as the press's ink, worked out by the render worker,
 * and how much `saveFor` scaled it. `flat` lays it on white first, for
 * files that keep nothing see-through. Its inks of their own are on plates
 * beside the four (`spots`), and not in those; black laid over what is
 * under it is the black of the four.
 */
async function separated(
  photo: Photo,
  output: Blob,
  saveFor: SaveFor,
  flat = false,
) {
  const png = await fileFor(photo, output, saveFor, 'image/png');
  const view = await colorView(photo.layout?.color, 'colors');
  const inked = await spotPlates(photo, () => sizeOf(png));
  const made = await renderEngine.separate(view, inked?.picture ?? png, flat);
  const spots = [];
  for (const { black, ...plate } of inked?.plates ?? []) {
    if (!black) spots.push(plate);
    else {
      plate.data.forEach((amount, p) => {
        made.ink[p * 4 + 3] = Math.max(made.ink[p * 4 + 3], amount);
      });
    }
  }
  const scale =
    saveFor === 'original' ? 1 : made.width / (await sizeOf(output)).width;
  return { ...made, scale, spots };
}

/** How large a picture's file is. */
async function sizeOf(picture: Blob): Promise<Size> {
  const bitmap = await createImageBitmap(picture);
  const { width, height } = bitmap;
  bitmap.close();
  return { width, height };
}

export async function cmykFile(
  photo: Photo,
  output: Blob,
  saveFor: SaveFor,
): Promise<Blob> {
  const { ink, alpha, icc, width, height, spots } = await separated(
    photo,
    output,
    saveFor,
  );
  const bytes = encodeCmykTiff(
    {
      ink,
      alpha,
      width,
      height,
      spots: spots.map(({ name, cmyk, data }) => ({ name, spot: cmyk, data })),
    },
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
  const { ink, width, height, scale, spots } = await separated(
    photo,
    output,
    saveFor,
    true,
  );
  const bleed = (photo.layout?.bleed ?? 0) * scale;
  return writeCmykPdf(
    { ink, width, height, spots },
    (photo.layout?.ppi ?? 72) * scale,
    pdfxFor(photo.layout?.color, title, Date.now(), {
      version: 'X-1a',
      bleed,
    }),
    // The ink deflated by the engine's file workers, never on this thread.
    renderEngine.deflate,
  );
}
