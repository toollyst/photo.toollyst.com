import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { loadPdfJs } from '../../../shared/lib/pdfjs';
import { announceSkipped, openSvg } from './open-svg';

/*
 * PDF files (and Illustrator files saved PDF compatible) come in as
 * drawings, as Illustrator opens them: each page's
 * vectors, text and pictures as layers on a see-through canvas the page's
 * size, a photo per page. pdf.js reads the file in its worker and draws
 * each page as SVG; the SVG opener does the rest, so a page is what that
 * drawing is.
 */

/** Illustrator's types for its own files. */
const ILLUSTRATOR_TYPES = [
  'application/illustrator',
  'application/vnd.adobe.illustrator',
];

/**
 * An Illustrator file, by its type or its name. Saved with Create PDF
 * Compatible File (Illustrator's default), it is a PDF and opens as one.
 */
const isIllustratorFile = (file: File) =>
  ILLUSTRATOR_TYPES.includes(file.type) || /\.ai$/i.test(file.name);

/** A PDF file (or an Illustrator file, which is one), by its type or its name. */
export const isPdfFile = (file: File) =>
  file.type === 'application/pdf' ||
  /\.pdf$/i.test(file.name) ||
  isIllustratorFile(file);

/** Pages opened from one file, at most. */
export const MAX_PDF_PAGES = 20;

/** A PDF's points as pixels: 96 to the inch, as our PDFs are written. */
const PX_PER_POINT = 96 / 72;

/** A PDF's first pages (up to `MAX_PDF_PAGES`) as SVG markup, and how many it has. */
export async function pdfPages(
  bytes: Uint8Array,
): Promise<{ pages: string[]; total: number }> {
  const pdfjs = await loadPdfJs();
  const pdf = await pdfjs.getDocument({
    data: bytes,
    fontExtraProperties: true,
    isEvalSupported: false,
    // Pictures as pixels, not ImageBitmaps: the SVG drawing can't read those.
    isOffscreenCanvasSupported: false,
  }).promise;
  try {
    const pages: string[] = [];
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PDF_PAGES); n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: PX_PER_POINT });
      const graphics = new pdfjs.SVGGraphics(page.commonObjs, page.objs, true);
      graphics.embedFonts = true;
      const svg = await graphics.getSVG(await page.getOperatorList(), viewport);
      pages.push(new XMLSerializer().serializeToString(svg));
      page.cleanup();
    }
    return { pages, total: pdf.numPages };
  } finally {
    await pdf.destroy();
  }
}

const baseName = (name: string) =>
  name.replace(/\.(pdf|ai)$/i, '').trim() || 'Document';

/** How long opening may take before it says so. */
const SLOW_OPEN_MS = 400;

/** Opens PDF files, a photo per page with its drawing as layers. Returns their photo ids. */
export async function openPdfFiles(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    let busy: ReturnType<typeof toast.add> | null = null;
    // The first file loads the library, and long ones take a moment.
    const slow = setTimeout(() => {
      busy = toast.add({
        type: 'loading',
        title: translate('Opening the photo…'),
        timeout: 0,
      });
    }, SLOW_OPEN_MS);
    try {
      const { pages, total } = await pdfPages(
        new Uint8Array(await file.arrayBuffer()),
      );
      const name = baseName(file.name);
      const skipped = new Set<string>();
      for (const [index, text] of pages.entries()) {
        const opened = await openSvg({
          name: pages.length > 1 ? `${name} ${index + 1}` : name,
          text,
        });
        ids.push(opened.photoId);
        for (const part of opened.skipped) skipped.add(part);
      }
      announceSkipped(file.name, [...skipped]);
      if (total > pages.length) {
        toast.add({
          type: 'info',
          title: translate('Opened the first {count} pages of {name}', {
            count: pages.length,
            name: shortenMiddle(file.name),
          }),
        });
      }
    } catch {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", {
          name: shortenMiddle(file.name),
        }),
        description: isIllustratorFile(file)
          ? translate(
              'Save it in Illustrator with Create PDF Compatible File on. The first one needs a connection.',
            )
          : translate(
              'It is not a PDF file, it is locked, or it is damaged. The first PDF needs a connection.',
            ),
      });
    } finally {
      clearTimeout(slow);
      if (busy) toast.close(busy);
    }
  }
  return ids;
}
