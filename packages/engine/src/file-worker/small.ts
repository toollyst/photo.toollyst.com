import type { PictureAs } from './protocol';

/**
 * A picture file made `width` × `height`, as a WebP where the browser
 * encodes it (keeping see-through parts), else a PNG. Making a large one
 * small takes the thread it is made small on tens of milliseconds.
 */
export async function smallPicture(
  file: Blob,
  width: number,
  height: number,
  as: PictureAs = { type: 'image/webp', quality: 0.82 },
): Promise<Blob> {
  const bitmap = await createImageBitmap(file, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: 'high',
  });
  try {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available');
    context.drawImage(bitmap, 0, 0);
    return await canvas.convertToBlob(as);
  } finally {
    bitmap.close();
  }
}
