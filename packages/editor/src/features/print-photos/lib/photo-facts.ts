import type { PrintPhoto } from '@photo/doc';

import { outputOf, usePhotoStore } from '../../../entities/photo';
import { readWorkRecordOf } from '../../../entities/work';
import { stripExtension } from '../../../shared/lib/format';

/*
 * What Lightroom's output modules (Print, Slideshow) take of an open
 * photo: its finished picture's size and what its words can say; and the
 * blank page they are drawn on.
 */

/** Today, as the person's calendar has it: YYYY-MM-DD. */
function today() {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** A blank page of `color`, as a PNG to draw on. */
export async function blankPage(width: number, height: number, color: string) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas to make a page on.');
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
  return canvas.convertToBlob({ type: 'image/png' });
}

/** What a photo prints as: its finished picture's size and what a caption can say. */
export async function printPhoto(photoId: string): Promise<PrintPhoto> {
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
