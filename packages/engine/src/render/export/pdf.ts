import type { Piece } from '../../core/pixels/pieces';
import type { PdfSettings } from '../../layers/define';
import { PAGE_SIZES } from '../../layers/pdf/spec';
import { reading } from '../cache';
import { createCanvas } from '../canvas';
import { sdrPicture } from '../gpu/gain-map';
import { closePicture, type Picture } from '../gpu/picture';
import { ditheredCanvasOf } from '../gpu/readout';
import type { DocumentReport } from '../protocol';
import { STALE, type Work } from '../state';
import { type PdfPlacement, photoPageScale, writePdf } from './pdf-file';
import { cutPiece, cutPiecePicture } from './tiles';

/*
 * Worker only. A `pdf` output: this photo's result (or each of its
 * artboards) and the photos it names, a JPEG page each, from the 8-bit
 * engine's bitmaps or the GPU engine's pictures.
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

/**
 * A page's picture over white in 8 bits, on a canvas; null when it is left
 * out (a photo closed since: every photo that combined it redraws without
 * it; one that fails to compute throws).
 */
type PageCanvas = (source: PdfSource) => Promise<OffscreenCanvas | null>;

/** What making a file tells as it goes: what it does, and how far. */
export type Told = Pick<Work, 'status' | 'progress'>;

/**
 * The pages `pdfSources` lists, one page at a time, each a JPEG; `told`
 * how many are made of how many, when there is more than one.
 */
async function writePages(
  pdf: PdfSettings,
  artboards: readonly Piece[],
  live: () => boolean,
  pageCanvas: PageCanvas,
  told?: Told,
): Promise<DocumentReport> {
  const pages = [];
  const sources = pdfSources(pdf, artboards);
  const telling = sources.length > 1 ? told : undefined;
  telling?.status('Writing the PDF…');
  for (const [index, source] of sources.entries()) {
    telling?.progress?.(index, sources.length);
    if (!live()) throw STALE;
    const canvas = await pageCanvas(source);
    if (!canvas) continue;
    const jpeg = await canvas.convertToBlob({
      type: 'image/jpeg',
      quality: pdf.quality / 100,
    });
    pages.push({
      image: {
        // The encoder's blob as it is: the pages' bytes never all held.
        jpeg,
        width: canvas.width,
        height: canvas.height,
      },
      place: pdfPlacement(canvas.width, canvas.height, pdf),
    });
  }
  telling?.progress?.(sources.length, sources.length);
  return { blob: writePdf(pages), pages: pages.length };
}

/**
 * The pages `pdfSources` lists of an 8-bit picture, one page at a time,
 * other photos' pages left out: what the GPU engine's PDF is held to
 * (`bench-files.ts`) until the 8-bit engine goes (P7 WP9).
 */
export function encodeDocument(
  first: ImageBitmap,
  pdf: PdfSettings,
  artboards: readonly Piece[],
  live: () => boolean,
): Promise<DocumentReport> {
  return writePages(pdf, artboards, live, async (source) => {
    const bitmap =
      'photoId' in source
        ? null
        : source.piece
          ? cutPiece(first, source.piece)
          : first;
    if (!bitmap) return null;
    // A piece cut out here is this page's own, let go once on the page.
    const cut = 'piece' in source && source.piece !== null;
    return reading([bitmap], async () => {
      const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0);
      return canvas;
    }).finally(() => {
      if (cut) bitmap.close();
    });
  });
}

/**
 * Another open photo's shown picture, held while `use` runs; null when the
 * photo was closed since. `light`: it is an HDR photo's (`isHdr`).
 */
export type ShownPicture = <T>(
  photoId: string,
  use: (picture: Picture, light: boolean) => Promise<T>,
) => Promise<T | null>;

const WHITE = [1, 1, 1, 1] as const;

/** `box` of the picture over white, dithered to 8 bits, on a canvas. */
async function overWhite(
  device: GPUDevice,
  picture: Picture,
  box: Piece,
  /** An HDR photo's: its SDR picture. */
  light = false,
): Promise<OffscreenCanvas> {
  const cut = cutPiecePicture(device, picture, box, WHITE);
  const page = light ? sdrPicture(device, cut) : cut;
  if (page !== cut) closePicture(device, cut);
  try {
    return (await ditheredCanvasOf(device, page)).canvas;
  } finally {
    closePicture(device, page);
  }
}

/**
 * `encodeDocument` for the GPU engine's picture (and the other photos'
 * pictures, from `shown`): each page's box copied out over white in
 * floats, then dithered to 8 bits; pages stay JPEG. `first` is left to
 * the caller.
 */
export function encodeDocumentOfPicture(
  device: GPUDevice,
  first: Picture,
  pdf: PdfSettings,
  artboards: readonly Piece[],
  live: () => boolean,
  shown: ShownPicture,
  told?: Told,
  light = false,
): Promise<DocumentReport> {
  const whole = (picture: Picture): Piece => ({
    x: 0,
    y: 0,
    width: picture.width,
    height: picture.height,
  });
  return writePages(
    pdf,
    artboards,
    live,
    (source) =>
      'photoId' in source
        ? shown(source.photoId, (picture, itsLight) =>
            overWhite(device, picture, whole(picture), itsLight),
          )
        : overWhite(device, first, source.piece ?? whole(first), light),
    told,
  );
}
