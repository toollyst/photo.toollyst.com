import type { Piece } from '../../core/pieces';
import type { PdfSettings } from '../../layers/define';
import { PAGE_SIZES } from '../../layers/pdf/spec';
import { reading } from '../cache';
import { createCanvas } from '../canvas';
import { shownPixels } from '../pipeline';
import type { DocumentReport } from '../protocol';
import { STALE } from '../state';
import { type PdfPlacement, photoPageScale, writePdf } from './pdf-file';
import { cutPiece } from './tiles';

/*
 * Worker only. A `pdf` output: this photo's result (or each of its
 * artboards) and the photos it names, a JPEG page each.
 */

const PDF_MARGINS: Record<string, number> = { none: 0, small: 24, large: 54 };

/**
 * Fits an image on its page: centered inside the margins, or the page is
 * the image, as big as the document's resolution makes it.
 */
export function pdfPlacement(
  width: number,
  height: number,
  pdf: PdfSettings,
): PdfPlacement {
  const paper = PAGE_SIZES[pdf.size];
  if (!paper) {
    const scale = photoPageScale(width, height, pdf.ppi);
    const [w, h] = [width * scale, height * scale];
    return { pageWidth: w, pageHeight: h, x: 0, y: 0, width: w, height: h };
  }
  const landscape =
    pdf.orientation === 'landscape' ||
    (pdf.orientation === 'auto' && width > height);
  const [pageWidth, pageHeight] = landscape ? [paper[1], paper[0]] : paper;
  const margin = PDF_MARGINS[pdf.margin] ?? 0;
  const scale = Math.min(
    (pageWidth - margin * 2) / width,
    (pageHeight - margin * 2) / height,
  );
  const [w, h] = [width * scale, height * scale];
  return {
    pageWidth,
    pageHeight,
    x: (pageWidth - w) / 2,
    y: (pageHeight - h) / 2,
    width: w,
    height: h,
  };
}

/** What a page of the PDF shows: a piece of this photo's result (all of it when null), or another photo. */
export type PdfSource = { piece: Piece | null } | { photoId: string };

/**
 * The PDF's pages in order: this photo's result, or its artboards a page
 * each, then the other photos it names.
 */
export const pdfSources = (
  pdf: Pick<PdfSettings, 'photos'>,
  artboards: readonly Piece[],
): PdfSource[] => [
  ...(artboards.length
    ? artboards.map((piece) => ({ piece }))
    : [{ piece: null }]),
  ...pdf.photos.map((photoId) => ({ photoId })),
];

/** The pages `pdfSources` lists, one page at a time. */
export async function encodeDocument(
  first: ImageBitmap,
  pdf: PdfSettings,
  artboards: readonly Piece[],
  live: () => boolean,
): Promise<DocumentReport> {
  const pages = [];
  for (const source of pdfSources(pdf, artboards)) {
    const bitmap =
      'photoId' in source
        ? await shownPixels(source.photoId)
        : source.piece
          ? cutPiece(first, source.piece)
          : first;
    // A photo closed since: left out, as every photo that combined it
    // redraws without it. One that fails to compute throws (`shownPixels`).
    if (!bitmap) continue;
    // A piece cut out here is this page's own, let go once on the page.
    const cut = 'piece' in source && source.piece !== null;
    const page = await reading([bitmap], async () => {
      if (!live()) throw STALE;
      const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0);
      const jpeg = await canvas.convertToBlob({
        type: 'image/jpeg',
        quality: pdf.quality / 100,
      });
      return {
        image: {
          jpeg: new Uint8Array(await jpeg.arrayBuffer()),
          width: canvas.width,
          height: canvas.height,
        },
        place: pdfPlacement(canvas.width, canvas.height, pdf),
      };
    }).finally(() => {
      if (cut) bitmap.close();
    });
    pages.push(page);
  }
  return { blob: writePdf(pages), pages: pages.length };
}
