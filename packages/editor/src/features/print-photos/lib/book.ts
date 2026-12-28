import {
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
import { backdropPhoto, printPhoto } from './photo-facts';
import { pagesFile } from './print';

/*
 * Lightroom's Book: open photos laid out on a book's pages by the settings
 * (doc's `bookPages`: a cover, the page layouts in turn, captions, page
 * numbers), drawn and saved as Print saves its pages: one PDF the book's
 * size, or a JPEG a page.
 */

/**
 * The open photos as a book with the settings (made whole from what is
 * given). Throws when a photo isn't open or nothing fits a page.
 */
export async function bookPhotos(
  photoIds: readonly string[],
  given: Partial<BookSettings> | BookSettings,
): Promise<{ blob: Blob; name: string; pages: number; smaller?: Smaller }> {
  if (!photoIds.length) throw new Error('No photos for a book.');
  const settings = normalizeBookSettings(given);
  const photos: PrintPhoto[] = [];
  for (const id of photoIds) photos.push(await printPhoto(id));
  const pages = bookPages(settings, photos);
  if (!pages.length) throw new Error('No photo fits a page as set.');
  return pagesFile(pages, settings.format, 'Book', [
    ...photoIds,
    ...(await backdropPhoto(settings.backdrop)),
  ]);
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
