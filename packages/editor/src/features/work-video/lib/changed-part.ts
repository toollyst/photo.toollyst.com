/*
 * Where one small picture is another than the one before it.
 */

export type SmallPicture = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

/** A share of a picture. */
type Part = { x: number; y: number; width: number; height: number };

/** A picture's pixels with its longer side `most` long, white where it is clear. */
export function smallOf(
  picture: ImageBitmap,
  most: number,
): SmallPicture | null {
  const by = Math.min(1, most / Math.max(picture.width, picture.height));
  const width = Math.max(1, Math.round(picture.width * by));
  const height = Math.max(1, Math.round(picture.height * by));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  return { width, height, data };
}

/** A channel this far apart is another color: less is a resampling's. */
const APART = 10;

/** The box round all that changed, 0–1; null when nothing did, or the picture is of another size. */
export function changedPart(a: SmallPicture, b: SmallPicture): Part | null {
  const { width, height } = b;
  if (a.width !== width || a.height !== height) return null;
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (
        Math.abs(a.data[i] - b.data[i]) <= APART &&
        Math.abs(a.data[i + 1] - b.data[i + 1]) <= APART &&
        Math.abs(a.data[i + 2] - b.data[i + 2]) <= APART
      ) {
        continue;
      }
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  return right < 0
    ? null
    : {
        x: left / width,
        y: top / height,
        width: (right + 1 - left) / width,
        height: (bottom + 1 - top) / height,
      };
}
