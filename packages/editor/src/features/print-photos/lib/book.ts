import {
  type BookPage,
  type BookSettings,
  bookPages,
  normalizeBookSettings,
  type PrintPhoto,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { failureSaid } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import type { Smaller } from '../../../shared/lib/smaller';
import { saver } from '../../../shared/platform';
import { asOne, type MadeFiles, type MakeHow, OPEN_ONLY, saidOf } from './make';
import { backdropOf, printPhotosOf } from './page-photos';
import { pagesFiles } from './print';

/*
 * Lightroom's Book: photos laid out on a book's pages by the settings
 * (doc's `bookPages`: a cover, the page layouts in turn, captions, page
 * numbers), drawn and written as Print writes its pages: one PDF the
 * book's size, or a JPEG a page.
 */

/** The pages of a book of the photos, and every photo on them (its backdrop's too). Throws when nothing fits a page. */
export async function bookLayout(
  photoIds: readonly string[],
  settings: BookSettings,
): Promise<{ pages: BookPage[]; photos: PrintPhoto[]; often: string[] }> {
  if (!photoIds.length) throw new Error('No photos for a book.');
  const photos = await printPhotosOf(photoIds);
  const backdrop = await backdropOf(settings.backdrop);
  const pages = bookPages(
    { ...settings, backdrop: backdrop ? settings.backdrop : null },
    photos,
  );
  if (!pages.length) throw new Error('No photo fits a page as set.');
  return {
    pages,
    photos: backdrop ? [...photos, backdrop] : photos,
    often: backdrop ? [backdrop.id] : [],
  };
}

/**
 * The photos as a book with the settings (made whole from what is given),
 * its cover in a file of its own when `coverApart` says so: what a
 * printer that binds it asks for. Throws when a photo can't be read or
 * nothing fits a page.
 */
export async function bookFiles(
  photoIds: readonly string[],
  given: Partial<BookSettings> | BookSettings,
  how: MakeHow = OPEN_ONLY,
): Promise<MadeFiles> {
  const settings = normalizeBookSettings(given);
  const { pages, photos, often } = await bookLayout(photoIds, settings);
  const { format, coverApart, cover } = settings;
  if (!coverApart || !cover || format !== 'pdf' || pages.length < 2) {
    return pagesFiles(pages, photos, format, 'Book', how, often);
  }
  const outside = await pagesFiles([pages[0]], photos, format, 'Cover', {
    ...how,
    onDone: (done) => how.onDone?.(done, pages.length),
  });
  const inside = await pagesFiles(
    pages.slice(1),
    photos,
    format,
    'Book',
    { ...how, onDone: (done) => how.onDone?.(done + 1, pages.length) },
    often,
  );
  return {
    files: [...outside.files, ...inside.files],
    name: 'Book',
    pages: pages.length,
    ...saidOf(outside.smaller, inside.smaller),
  };
}

/** The open photos' book as one file: a PDF, a JPEG, or a ZIP of them. */
export async function bookPhotos(
  photoIds: readonly string[],
  given: Partial<BookSettings> | BookSettings,
): Promise<{ blob: Blob; name: string; pages: number; smaller?: Smaller }> {
  const { pages, smaller, ...made } = await bookFiles(photoIds, given);
  return { ...(await asOne(made)), pages, ...(smaller ? { smaller } : {}) };
}

/**
 * Makes the book and saves it, saying how it went; the book, or null when
 * it failed.
 */
export async function downloadBook(
  photoIds: readonly string[],
  settings: Partial<BookSettings> | BookSettings,
) {
  const progress = toast.add({
    type: 'loading',
    title: translate('Making the book…'),
    timeout: 0,
  });
  try {
    const made = await holdingLeave('export', () =>
      bookPhotos(photoIds, settings),
    );
    if (!(await saver().save(made.blob, made.name))) {
      toast.close(progress);
      return made;
    }
    toast.update(progress, {
      type: made.smaller ? 'info' : 'success',
      title: translate('Book saved: {count} pages', { count: made.pages }),
      ...(made.smaller ? { description: made.smaller.said } : {}),
      timeout: made.smaller ? 8000 : 4000,
    });
    return made;
  } catch (error) {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t make the book'),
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
