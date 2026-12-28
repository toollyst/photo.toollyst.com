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
  notDrawnSaid,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { printSmaller, type Smaller } from '../../../shared/lib/smaller';
import { saver } from '../../../shared/platform';
import { asOne, type MadeFiles, type MakeHow, OPEN_ONLY, saidOf } from './make';
import { PageMaker } from './page-maker';
import { printPhotosOf } from './page-photos';

/*
 * Lightroom's Print: photos laid out on pages by the settings
 * (doc's `printPages`), each page drawn by the engine on a blank page of
 * its paper's pixels and saved as a JPEG, or every page in one PDF the
 * paper's size (Print to File; a printer takes either).
 */

/** What a print says when its pages are at a lower resolution than asked (`askedPpi`). */
function lowered(pages: readonly PrintPage[]): Smaller | undefined {
  const page = pages.find((each) => each.askedPpi);
  if (!page?.askedPpi) return undefined;
  const ppi = (page.width / page.points.width) * 72;
  return printSmaller(page.askedPpi, ppi, MAX_CANVAS);
}

/** The layer that writes a page's file, apart from those that draw it. */
export function writtenBy(steps: PrintPage['steps']) {
  const isFile = ({ toolId }: PrintPage['steps'][number]) =>
    toolId === 'layer:encode';
  return { drawn: steps.filter((s) => !isFile(s)), file: steps.filter(isFile) };
}

/** Each page a JPEG, drawn one after the other; `each` hears of it before the next is. */
export async function eachPage(
  pages: readonly PrintPage[],
  photos: readonly PrintPhoto[],
  how: MakeHow,
  each: (jpeg: Blob, index: number) => void,
  often: readonly string[] = [],
): Promise<NotDrawn[]> {
  const missing: NotDrawn[] = [];
  const maker = new PageMaker(photos, how.photoOf, false, often);
  try {
    for (const [index, page] of pages.entries()) {
      how.signal?.throwIfAborted();
      const { drawn, file } = writtenBy(page.steps);
      const [made] = await maker.draw(
        { ...page, steps: drawn },
        async (on) => {
          missing.push(...on.missing);
          return on.files(file);
        },
        how.signal,
      );
      each(made.blob, index);
      how.onDone?.(index + 1, pages.length);
    }
  } finally {
    maker.close();
  }
  return missing;
}

/**
 * Pages drawn and written: one PDF of them all the paper's size, or a JPEG
 * a page; `smaller` when they are at a lower resolution than asked, or a
 * layer of the photos on them or of a page couldn't be drawn.
 */
export async function pagesFiles(
  pages: readonly PrintPage[],
  photos: readonly PrintPhoto[],
  format: 'pdf' | 'jpeg',
  name: string,
  how: MakeHow,
  often?: readonly string[],
): Promise<MadeFiles> {
  const made: Blob[] = [];
  const missing = await eachPage(
    pages,
    photos,
    how,
    (jpeg) => made.push(jpeg),
    often,
  );
  const said = saidOf(
    notDrawnSaid(missing, { photos: photos.length > 1 }),
    lowered(pages),
  );
  const count = { name, pages: pages.length, ...said };
  if (format === 'pdf') {
    const blob = writePdf(
      pages.map((page, index) => ({
        image: { jpeg: made[index], width: page.width, height: page.height },
        place: {
          pageWidth: page.points.width,
          pageHeight: page.points.height,
          x: 0,
          y: 0,
          width: page.points.width,
          height: page.points.height,
          ...(page.trim ? { trim: page.trim } : {}),
        },
      })),
    );
    return { ...count, files: [{ name: `${name}.pdf`, blob }] };
  }
  // Each JPEG says its paper's resolution, so it prints the page's size.
  const files: MadeFiles['files'] = [];
  for (const [index, blob] of made.entries()) {
    const ppi = (pages[index].width / pages[index].points.width) * 72;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const number = `-${String(index + 1).padStart(2, '0')}`;
    files.push({
      name: `${name}${made.length > 1 ? number : ''}.jpg`,
      blob: new Blob([withDensity(bytes, blob.type, ppi)], {
        type: blob.type,
      }),
    });
  }
  return { ...count, files };
}

/** The pages a print makes of the photos. Throws when nothing fits. */
export async function printLayout(
  photoIds: readonly string[],
  settings: PrintSettings,
): Promise<{ pages: PrintPage[]; photos: PrintPhoto[] }> {
  if (!photoIds.length) throw new Error('No photos to print.');
  const photos = await printPhotosOf(photoIds);
  const pages = printPages(settings, photos);
  if (!pages.length) throw new Error('No photo fits the page as set.');
  return { pages, photos };
}

/**
 * The photos printed with the settings (made whole from what is given):
 * one PDF of every page, or the pages as JPEG files. Throws when a photo
 * can't be read or nothing fits.
 */
export async function printFiles(
  photoIds: readonly string[],
  given: Partial<PrintSettings> | PrintSettings,
  how: MakeHow = OPEN_ONLY,
): Promise<MadeFiles> {
  const settings = normalizePrintSettings(given);
  const { pages, photos } = await printLayout(photoIds, settings);
  const name = photos.length === 1 ? photos[0].facts.name : 'Print';
  return pagesFiles(pages, photos, settings.format, name, how);
}

/** The open photos' print as one file: a PDF, a JPEG, or a ZIP of them. */
export async function printPhotos(
  photoIds: readonly string[],
  given: Partial<PrintSettings> | PrintSettings,
): Promise<{ blob: Blob; name: string; pages: number; smaller?: Smaller }> {
  const { pages, smaller, ...made } = await printFiles(photoIds, given);
  return { ...(await asOne(made)), pages, ...(smaller ? { smaller } : {}) };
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
