/** Recent's widest card at twice the pixels, and how tall one may be. */
const WIDTH = 560;
const MAX_HEIGHT = 1120;

/** A thumbnail's size for a picture of `width` × `height`. */
export function thumbSize(width: number, height: number) {
  const scale = Math.min(1, WIDTH / width, MAX_HEIGHT / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * A work's thumbnail: the result made small (WebP where the browser
 * encodes it, keeping see-through parts; else PNG).
 */
export async function workThumbnail(
  picture: Blob,
  { width, height }: { width: number; height: number },
): Promise<{ blob: Blob; width: number; height: number }> {
  const size = thumbSize(width, height);
  const bitmap = await createImageBitmap(picture, {
    resizeWidth: size.width,
    resizeHeight: size.height,
    resizeQuality: 'high',
  });
  try {
    const canvas = new OffscreenCanvas(size.width, size.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available');
    context.drawImage(bitmap, 0, 0);
    const blob = await canvas.convertToBlob({
      type: 'image/webp',
      quality: 0.82,
    });
    return { blob, ...size };
  } finally {
    bitmap.close();
  }
}
