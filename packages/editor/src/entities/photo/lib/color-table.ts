import { type ColorTablePlan, colorTablePlan } from '@photo/doc';
import { colorPicture, renderEngine } from '@photo/engine';

import { usePhotoStore } from '../model/store';

let made = 0;

/**
 * What the photo's corrections make of every color (`colorPicture`), for a
 * color table: they are drawn over a picture of the colors as they are
 * over the photo. Null when none of them can be in a table; `left` are
 * those that can't.
 */
export async function recolored(photoId: string): Promise<{
  pixels: Uint8ClampedArray<ArrayBuffer> | null;
  left: ColorTablePlan['left'];
}> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  const { jobs, left } = colorTablePlan(photo);
  if (!jobs.length) return { pixels: null, left };
  const { width, height, data } = colorPicture();
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No 2D canvas to draw the colors on.');
  context.putImageData(new ImageData(data, width, height), 0, 0);
  const key = `colors:${++made}`;
  void renderEngine.open(
    key,
    await canvas.convertToBlob({ type: 'image/png' }),
  );
  try {
    const drawn = await renderEngine.paint(key, {
      under: [],
      draw: jobs,
      clear: false,
    });
    if (!drawn) return { pixels: null, left };
    context.drawImage(drawn.picture, 0, 0);
    drawn.picture.close();
    return { pixels: context.getImageData(0, 0, width, height).data, left };
  } finally {
    renderEngine.close(key);
  }
}
