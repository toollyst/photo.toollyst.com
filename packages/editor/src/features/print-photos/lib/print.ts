import {
  normalizePrintSettings,
  type PrintPhoto,
  type PrintSettings,
  printPages,
} from '@photo/doc';
import { writePdf } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { outputOf, renderSteps, usePhotoStore } from '../../../entities/photo';
import { readWorkRecordOf } from '../../../entities/work';
import { translate } from '../../../shared/i18n';
import { stripExtension } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { createZip } from '../../../shared/lib/zip';
import { saver } from '../../../shared/platform';

/*
 * Lightroom's Print: open photos laid out on pages by the settings
 * (doc's `printPages`), each page drawn by the engine on a blank page of
 * its paper's pixels and saved as a JPEG, or every page in one PDF the
 * paper's size (Print to File; a printer takes either).
 */

/** Today, as the person's calendar has it: YYYY-MM-DD. */
function today() {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** A blank page of `color`, as a PNG to draw on. */
async function blankPage(width: number, height: number, color: string) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas to make a page on.');
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
  return canvas.convertToBlob({ type: 'image/png' });
}

/** What a photo prints as: its finished picture's size and what a caption can say. */
async function printPhoto(photoId: string): Promise<PrintPhoto> {
  await usePhotoStore.getState().computePhoto(photoId);
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const output = outputOf(photo, results[photoId]);
  const record = await readWorkRecordOf(photoId).catch(() => null);
  return {
    id: photoId,
    size: { width: output.width, height: output.height },
    facts: {
      name: stripExtension(photo.name),
      info: photo.info,
      file: record?.file ?? null,
      width: output.width,
      height: output.height,
      today: today(),
    },
  };
}

let runs = 0;

/**
 * The open photos printed with the settings (made whole from what is
 * given): one PDF of every page, or the pages as JPEG files (one on its
 * own, several in a ZIP). Throws when a photo isn't open or nothing fits.
 */
export async function printPhotos(
  photoIds: readonly string[],
  given: Partial<PrintSettings> | PrintSettings,
): Promise<{ blob: Blob; name: string; pages: number }> {
  if (!photoIds.length) throw new Error('No photos to print.');
  const settings = normalizePrintSettings(given);
  const photos: PrintPhoto[] = [];
  for (const id of photoIds) photos.push(await printPhoto(id));
  const pages = printPages(settings, photos);
  if (!pages.length) throw new Error('No photo fits the page as set.');
  runs += 1;
  const made: Blob[] = [];
  for (const [index, page] of pages.entries()) {
    const blank = await blankPage(page.width, page.height, page.background);
    made.push(await renderSteps(`print:${runs}:${index}`, blank, page.steps));
  }
  const name = photos.length === 1 ? photos[0].facts.name : 'Print';
  if (settings.format === 'pdf') {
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
    return { blob, name: `${name}.pdf`, pages: pages.length };
  }
  if (made.length === 1) {
    return { blob: made[0], name: `${name}.jpg`, pages: 1 };
  }
  const blob = await createZip(
    made.map((page, index) => ({
      name: `${name}-${String(index + 1).padStart(2, '0')}.jpg`,
      blob: page,
    })),
  );
  return { blob, name: `${name}.zip`, pages: made.length };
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
    saver().save(printed.blob, printed.name);
    toast.update(progress, {
      type: 'success',
      title:
        printed.pages === 1
          ? translate('1 page printed to a file')
          : translate('{count} pages printed to a file', {
              count: printed.pages,
            }),
      timeout: 4000,
    });
    return printed;
  } catch {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t make the print'),
      description: translate(
        'Check that the photos are open and fit the page, then try again.',
      ),
      timeout: 6000,
    });
    return null;
  }
}
