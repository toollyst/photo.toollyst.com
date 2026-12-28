import { renderEngine } from '@photo/engine';

/** Recent's widest card at twice the pixels, and how tall one may be. */
const WIDTH = 560;
const MAX_HEIGHT = 1120;
export const THUMB_BOX = { width: WIDTH, height: MAX_HEIGHT };

/** A thumbnail's size for a picture of `width` × `height`. */
export function thumbSize(width: number, height: number) {
  const scale = Math.min(1, WIDTH / width, MAX_HEIGHT / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** A work's thumbnail: the result made small, off the window. */
export async function workThumbnail(
  picture: Blob,
  { width, height }: { width: number; height: number },
): Promise<{ blob: Blob; width: number; height: number }> {
  const size = thumbSize(width, height);
  const blob = await renderEngine.smallPicture(
    picture,
    size.width,
    size.height,
  );
  return { blob, ...size };
}
