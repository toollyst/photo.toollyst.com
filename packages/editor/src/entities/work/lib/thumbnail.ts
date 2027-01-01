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

/** A thumbnail's file, and how large it is. */
export type WorkThumb = { blob: Blob; width: number; height: number };

/** A picture drawn for it as a thumbnail's file. The picture is let go. */
export async function drawnThumbnail(picture: ImageBitmap): Promise<WorkThumb> {
  const { width, height } = picture;
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('bitmaprenderer')?.transferFromImageBitmap(picture);
  const blob = await canvas.convertToBlob({
    type: 'image/webp',
    quality: 0.82,
  });
  return { blob, width, height };
}

/** A work's thumbnail: the result made small, off the window. */
export async function workThumbnail(
  picture: Blob,
  { width, height }: { width: number; height: number },
): Promise<WorkThumb> {
  const size = thumbSize(width, height);
  const blob = await renderEngine.smallPicture(
    picture,
    size.width,
    size.height,
  );
  return { blob, ...size };
}
