import { type Gathered, gather } from '../filters/gather';
import { type Gray, leanOf } from '../filters/straight-lines';

/* Worker only: a picture's straight lines (`questions.ts`). */

/** A picture in gray; where it is clear, on black, or `clear` when it is given. */
function grayOf(picture: ImageBitmap, clear?: number): Gray {
  const { width, height } = picture;
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('No canvas to read the picture on.');
  context.drawImage(picture, 0, 0);
  picture.close();
  const { data } = context.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);
  for (let p = 0; p < gray.length; p++) {
    const i = p * 4;
    if (clear !== undefined && data[i + 3] < 255) {
      gray[p] = clear;
      continue;
    }
    gray[p] =
      ((0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) *
        data[i + 3]) /
      255;
  }
  return { width, height, data: gray };
}

export const leanIn = (picture: ImageBitmap): number | null =>
  leanOf(grayOf(picture));

export const gatheredIn = (picture: ImageBitmap): Gathered =>
  gather(grayOf(picture, Number.NaN));
