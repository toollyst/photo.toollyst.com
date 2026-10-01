import type { ToolContext } from '@photo/director';
import { z } from 'zod';

import type { DocumentDeps, PhotoView } from './deps';

export const PhotoId = z
  .string()
  .min(1)
  .nullable()
  .describe(
    'Id of the photo, from list_photos; null for the one the person is editing.',
  );

/** The photo a call is about, and the ids of the other open photos in order. */
export function photoOf(
  deps: Pick<DocumentDeps, 'photos'>,
  context: ToolContext,
  photoId: string | null,
): { photo: PhotoView; others: string[] } {
  const { photos, activeId } = deps.photos(context);
  if (!photos.length) {
    throw new Error('No photo is open. The person opens photos in the editor.');
  }
  const id = photoId ?? activeId;
  if (!id) {
    throw new Error(
      'No photo is being edited now (the Start page is showing). Give a photoId from list_photos.',
    );
  }
  const photo = photos.find((each) => each.id === id);
  if (!photo) {
    throw new Error(`There is no photo ${id}. list_photos lists them.`);
  }
  return {
    photo,
    others: photos.filter((each) => each.id !== id).map((each) => each.id),
  };
}
