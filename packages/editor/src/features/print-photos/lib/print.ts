import {
  normalizePrintSettings,
  type PrintPage,
  type PrintPhoto,
  type PrintSettings,
  printPages,
} from '@photo/doc';
import { MAX_CANVAS, withDensity, writePdf } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  failureSaid,
  type NotDrawn,
  notDrawn,
  notDrawnSaid,
  renderSteps,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import {
  allSaid,
  printSmaller,
  type Smaller,
} from '../../../shared/lib/smaller';
import { createZip } from '../../../shared/lib/zip';
import { saver } from '../../../shared/platform';
import { blankPage, printPhoto } from './photo-facts';

/*
 * Lightroom's Print: open photos laid out on pages by the settings
 * (doc's `printPages`), each page drawn by the engine on a blank page of
 * its paper's pixels and saved as a JPEG, or every page in one PDF the
 * paper's size (Print to File; a printer takes either).
 */

let runs = 0;

/** What a print says when its pages are at a lower resolution than asked (`askedPpi`). */
function lowered(pages: readonly PrintPage[]): Smaller | undefined {
  const page = pages.find((each) => each.askedPpi);
  if (!page?.askedPpi) return undefined;
  const ppi = (page.width / page.points.width) * 72;
  return printSmaller(page.askedPpi, ppi, MAX_CANVAS);
}

/**
 * Pages drawn (each the engine's layers on a blank page) and saved: one
 * PDF of them all the paper's size, or a JPEG a page (several in a ZIP);
 * `smaller` when they are at a lower resolution than asked, or a layer of
 * the photos on them (`photoIds`) or of a page couldn't be drawn.
 */
export async function pagesFile(
  pages: readonly PrintPage[],
  format: 'pdf' | 'jpeg',
  name: string,
  photoIds: readonly string[],
): Promise<{ blob: Blob; name: string; pages: number; smaller?: Smaller }> {
  const notIn: NotDrawn[] = notDrawn(photoIds);
  runs += 1;
  const made: Blob[] = [];
  for (const [index, page] of pages.entries()) {
    const blank = await blankPage(page.width, page.height, page.background);
    made.push(
      await renderSteps(`print:${runs}:${index}`, blank, page.steps, {
        missing: (layers) => notIn.push(...layers),
      }),
    );
  }
  const smaller = allSaid(
    notDrawnSaid(notIn, { photos: photoIds.length > 1 }),
    lowered(pages),
  );
  const said = smaller ? { smaller } : {};
  if (format === 'pdf') {
    const blob = writePdf(
      await Promise.all(
        pages.map(async (page, index) => ({
          image: {
            jpeg: new Uint8Array(await made[index].arrayBuffer()),
            width: page.width,
            height: page.height,
          },
          place: {
            pageWidth: page.points.width,
            pageHeight: page.points.height,
            x: 0,
            y: 0,
            width: page.points.width,
            height: page.points.height,
          },
        })),
      ),
    );
    return { blob, name: `${name}.pdf`, pages: pages.length, ...said };
  }
  // Each JPEG says its paper's resolution, so it prints the page's size.
  const files = await Promise.all(
    made.map(async (blob, index) => {
      const ppi = (pages[index].width / pages[index].points.width) * 72;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      return new Blob([withDensity(bytes, blob.type, ppi)], {
        type: blob.type,
      });
    }),
  );
  if (files.length === 1) {
    return { blob: files[0], name: `${name}.jpg`, pages: 1, ...said };
  }
  const blob = await createZip(
    files.map((page, index) => ({
      name: `${name}-${String(index + 1).padStart(2, '0')}.jpg`,
      blob: page,
    })),
  );
  return { blob, name: `${name}.zip`, pages: made.length, ...said };
}

/**
 * The open photos printed with the settings (made whole from what is
 * given): one PDF of every page, or the pages as JPEG files (one on its
 * own, several in a ZIP). Throws when a photo isn't open or nothing fits.
 */
export async function printPhotos(
  photoIds: readonly string[],
  given: Partial<PrintSettings> | PrintSettings,
): Promise<{ blob: Blob; name: string; pages: number; smaller?: Smaller }> {
  if (!photoIds.length) throw new Error('No photos to print.');
  const settings = normalizePrintSettings(given);
  const photos: PrintPhoto[] = [];
  for (const id of photoIds) photos.push(await printPhoto(id));
  const pages = printPages(settings, photos);
  if (!pages.length) throw new Error('No photo fits the page as set.');
  const name = photos.length === 1 ? photos[0].facts.name : 'Print';
  return pagesFile(pages, settings.format, name, photoIds);
}

/**
 * Prints the photos to a file and saves it, saying how it went; the
 * print, or null when it failed.
 */
export async function downloadPrint(
  photoIds: readonly string[],
  settings: Partial<PrintSettings> | PrintSettings,
) {
  const progress = toast.add({
    type: 'loading',
    title: translate('Making the print…'),
    timeout: 0,
  });
  try {
    const printed = await holdingLeave('export', () =>
      printPhotos(photoIds, settings),
    );
    if (!(await saver().save(printed.blob, printed.name))) {
      toast.close(progress);
      return printed;
    }
    toast.update(progress, {
      type: printed.smaller ? 'info' : 'success',
      title:
        printed.pages === 1
          ? translate('1 page printed to a file')
          : translate('{count} pages printed to a file', {
              count: printed.pages,
            }),
      ...(printed.smaller ? { description: printed.smaller.said } : {}),
      timeout: printed.smaller ? 8000 : 4000,
    });
    return printed;
  } catch (error) {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t make the print'),
      description: failureSaid(
        error,
        translate(
          'Check that the photos are open and fit the page, then try again.',
        ),
      ),
      timeout: 6000,
    });
    return null;
  }
}
