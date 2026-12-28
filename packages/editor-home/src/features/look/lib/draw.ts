import type { LookPicture } from '@photo/editor';

import type { Placed } from './view';

/** From this many screen pixels for each of the photo's, its pixels show as squares. */
const PIXELATED = 3;

/** A photo's thumbnail, or a picture of it: whole, or a part of it. */
export type Drawable =
  | { image: HTMLImageElement }
  | { of: LookPicture; own: boolean };

/**
 * Draws what of a photo is in its place on the place's canvas, whose
 * pixels are the screen's: at 100 % a pixel of the photo is one of them.
 * Only what is seen is read, however large the picture.
 */
export function drawPhoto(
  canvas: HTMLCanvasElement,
  { left, top, width, height, scale }: Placed,
  ratio: number,
  pictures: readonly Drawable[],
) {
  const context = canvas.getContext('2d');
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const each of pictures) {
    const part =
      'of' in each ? each.of.part : { x: 0, y: 0, width: 1, height: 1 };
    const from = 'of' in each ? each.of.picture : each.image;
    const size =
      'of' in each
        ? each.of
        : { width: each.image.naturalWidth, height: each.image.naturalHeight };
    // Where the picture lies, in the canvas's pixels.
    const x = Math.round((left + part.x * width) * ratio);
    const y = Math.round((top + part.y * height) * ratio);
    const wide = part.width * width * ratio;
    const high = part.height * height * ratio;
    // What of it is in the canvas, in its own pixels: whole ones, so none is blurred at the edge.
    const across = size.width / wide;
    const down = size.height / high;
    const x0 = Math.max(0, Math.floor(-x * across));
    const y0 = Math.max(0, Math.floor(-y * down));
    const x1 = Math.min(size.width, Math.ceil((canvas.width - x) * across));
    const y1 = Math.min(size.height, Math.ceil((canvas.height - y) * down));
    if (x1 <= x0 || y1 <= y0) continue;
    const isOwn = 'of' in each && each.own;
    context.imageSmoothingEnabled = !isOwn || scale < PIXELATED;
    // A whole photo made small well takes longer than a frame: what is made for its place already is.
    context.imageSmoothingQuality = isOwn ? 'low' : 'high';
    context.drawImage(
      from,
      x0,
      y0,
      x1 - x0,
      y1 - y0,
      x + x0 / across,
      y + y0 / down,
      (x1 - x0) / across,
      (y1 - y0) / down,
    );
  }
}

/** A square of a photo round a point of it (in shares), `span` of its pixels wide, on a square canvas. */
export function drawRound(
  canvas: HTMLCanvasElement,
  { picture, part, width, height }: LookPicture,
  photo: { width: number; height: number },
  at: { x: number; y: number },
  span: number,
) {
  const side = canvas.width;
  const context = canvas.getContext('2d');
  if (!context) return;
  // The picture's pixels for each of the photo's: fewer when it was made small.
  const has = width / (part.width * photo.width);
  const wide = span * has;
  let from: CanvasImageSource = picture;
  let x = ((at.x - part.x) / part.width) * width - wide / 2;
  let y = ((at.y - part.y) / part.height) * height - wide / 2;
  let length = wide;
  // Halved until it is nearly there: only what is seen of a large picture is read, and no pixel is skipped.
  for (let size = side; length > side * 2; ) {
    while (size * 2 < length) size *= 2;
    const less = new OffscreenCanvas(size, size);
    const to = less.getContext('2d');
    if (!to) return;
    to.imageSmoothingQuality = 'low';
    to.drawImage(from, x, y, length, length, 0, 0, size, size);
    from = less;
    x = 0;
    y = 0;
    length = size;
    size = side;
  }
  context.clearRect(0, 0, side, side);
  context.imageSmoothingQuality = 'low';
  context.drawImage(from, x, y, length, length, 0, 0, side, side);
}
