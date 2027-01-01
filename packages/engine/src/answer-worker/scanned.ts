import { photosOnScan, type ScannedPhoto } from '../filters/scan-photos';

/* Worker only: the photos on a scan (`questions.ts`). */

export function scannedIn(picture: ImageBitmap): ScannedPhoto[] {
  const { width, height } = picture;
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('No canvas to read the picture on.');
  context.drawImage(picture, 0, 0);
  picture.close();
  return photosOnScan(context.getImageData(0, 0, width, height));
}
