import { measuredInUnits, zoneSpans } from '@photo/doc';
import { type AreaMeasure, areaMeasure } from '@photo/engine';

import { documentPixels, usePhotoStore } from '../../../entities/photo';
import { selectionMask } from './area';

/**
 * Photoshop's Analysis › Record Measurements for the selection: its
 * area, perimeter, circularity, bounds and the gray values of the
 * picture inside it (layers and all, before export settings), in the
 * document's units. Null when nothing is selected.
 */
export async function measureSelection(
  photoId: string,
): Promise<(AreaMeasure & { unit: string }) | null> {
  const report = await selectionMask(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!report || !photo) return null;
  const bitmap = await createImageBitmap(report.blob);
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No 2D canvas to measure on.');
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const drawn = context.getImageData(0, 0, width, height).data;
  const alpha = new Uint8Array(width * height);
  for (let p = 0; p < alpha.length; p++) alpha[p] = drawn[p * 4 + 3];
  // The picture as it shows, export settings left out, at the mask's size.
  const shown = {
    steps: photo.steps.slice(0, zoneSpans(photo).layer[1]),
    groups: photo.groups,
  };
  const picture = await documentPixels(
    photo.source.blob,
    shown,
    Math.max(width, height),
  );
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = Math.min(
      picture.height - 1,
      Math.floor((y * picture.height) / height),
    );
    for (let x = 0; x < width; x++) {
      const at =
        (from * picture.width +
          Math.min(
            picture.width - 1,
            Math.floor((x * picture.width) / width),
          )) *
        4;
      rgba.set(picture.data.subarray(at, at + 4), (y * width + x) * 4);
    }
  }
  const measured = areaMeasure(alpha, width, height, rgba);
  return measured ? measuredInUnits(photo, measured) : null;
}
