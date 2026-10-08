import type { PdfSettings } from '../../layers/define';
import { PAGE_SIZES } from '../../layers/pdf/spec';
import { reading } from '../cache';
import { createCanvas } from '../canvas';
import { shownPixels } from '../pipeline';
import type { DocumentReport } from '../protocol';
import { STALE } from '../state';
import { type PdfPlacement, writePdf } from './pdf-file';

/*
 * Worker only. A `pdf` output: this photo's result and the photos it names,
 * a JPEG page each.
 */

const PDF_MARGINS: Record<string, number> = { none: 0, small: 24, large: 54 };
/** "Same as photo" pages are 96 pixels to the inch, as screens show them. */
const PDF_FIT_SCALE = 0.75;
/** The largest page PDF readers accept, in points. */
const PDF_MAX_SIDE = 14400;

/** Fits an image on its page: centered inside the margins, or the page is the image. */
function pdfPlacement(
  width: number,
  height: number,
  pdf: PdfSettings,
): PdfPlacement {
  const paper = PAGE_SIZES[pdf.size];
  if (!paper) {
    const scale = Math.min(
      PDF_FIT_SCALE,
      PDF_MAX_SIDE / Math.max(width, height),
    );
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

/** This photo's result as page 1, then the other photos the PDF names, one page at a time. */
export async function encodeDocument(
  first: ImageBitmap,
  pdf: PdfSettings,
  live: () => boolean,
): Promise<DocumentReport> {
  const pages = [];
  for (const [index, id] of ['', ...pdf.photos].entries()) {
    const bitmap = index === 0 ? first : await shownPixels(id);
    if (!bitmap) continue;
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
    });
    pages.push(page);
  }
  return { blob: writePdf(pages), pages: pages.length };
}
