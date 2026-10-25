import type { Size } from '@photo/engine';

import {
  createPhoto,
  type Photo,
  setPhotoOrigin,
  usePhotoStore,
} from '../../../entities/photo';

/**
 * A new photo of a see-through canvas `size`, named `name`, open in the
 * workspace: what a file opened as layers (SVG, PSD) is put on. `bits`:
 * the bits a sample of the file its layers come from (a 16-bit PSD's).
 */
export async function openClearPhoto(
  size: Size,
  name: string,
  bits?: number,
): Promise<Photo> {
  const canvas = new OffscreenCanvas(size.width, size.height);
  // A canvas encodes only once it has a context: clear, as drawn.
  canvas.getContext('2d');
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  const { photo } = await createPhoto(blob, `${name}.png`, undefined, {
    bits,
  });
  // Made here, so made again: its work keeps no picture of it.
  setPhotoOrigin(photo.id, { kind: 'canvas', background: null });
  usePhotoStore.getState().addPhotos([photo]);
  return photo;
}
