import type { Rect, Size } from '@photo/engine';

const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** A part (0–1) of a photo as pictures of it, one over another, show it; `size`: how large the whole would be. */
export function picturePart(
  pictures: readonly { picture: CanvasImageSource; box?: Rect }[],
  part: Rect,
  size: Size,
): ImageBitmap | null {
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(part.width * size.width)),
    Math.max(1, Math.round(part.height * size.height)),
  );
  const context = canvas.getContext('2d');
  if (!context) return null;
  const kx = canvas.width / part.width;
  const ky = canvas.height / part.height;
  for (const { picture, box = WHOLE } of pictures) {
    context.drawImage(
      picture,
      (box.x - part.x) * kx,
      (box.y - part.y) * ky,
      box.width * kx,
      box.height * ky,
    );
  }
  return canvas.transferToImageBitmap();
}
