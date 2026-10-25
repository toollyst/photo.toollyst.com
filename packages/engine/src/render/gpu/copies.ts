import { rgbOfHex } from '../../core/color-space';
import type { Rect, Size } from '../../core/types';
import { previewScaleOf, scaledSize, thumbnailSizeOf } from '../copy-sizes';
import { blendPictures } from './blend';
import { emptyPicture } from './empty';
import { closePicture, type Picture } from './picture';
import { mappedPicture } from './resample';

/*
 * Worker only. A picture's smaller copies on the GPU: the preview a large
 * photo is computed on first (`previews.ts`'s proxy), the thumbnail
 * (`encode.ts`'s `thumbnailOf`), a part fit to a side (a frame for the
 * screen, what an agent measures). Each is the picture drawn smaller by
 * `mappedPicture`: premultiplied, read from its halves (each the mean of
 * four pixels) at the one that matches how much it shrinks, the two
 * nearest blended. Sizes from `copy-sizes.ts`, the same as the 8-bit
 * engine's.
 */

const wholeOf = (picture: Picture): Rect => ({
  x: 0,
  y: 0,
  width: picture.width,
  height: picture.height,
});

/**
 * `box` of the picture (pixels, all of it by default) drawn at `size`. A
 * new picture; `picture` is left to the caller.
 */
export function scaledPicture(
  device: GPUDevice,
  picture: Picture,
  size: Size,
  box: Rect = wholeOf(picture),
): Picture {
  const kx = size.width / box.width;
  const ky = size.height / box.height;
  return mappedPicture(
    device,
    picture,
    (s, t) => [
      (s * picture.width - box.x) * kx,
      (t * picture.height - box.y) * ky,
    ],
    size,
    null,
  );
}

/**
 * The photo's preview copy (2048 px on the long side), or null when it is
 * small enough to preview as it is. A new picture; `source` is left to the
 * caller.
 */
export function previewPicture(
  device: GPUDevice,
  source: Picture,
): Picture | null {
  const scale = previewScaleOf(source);
  return scale < 1
    ? scaledPicture(device, source, scaledSize(source, scale))
    : null;
}

/**
 * The picture's thumbnail (fit to 176 px, never enlarged), over `matte`
 * (`#rrggbb`) when given, as a JPEG output fills behind transparency. A
 * new picture; `picture` is left to the caller.
 */
export function thumbnailPicture(
  device: GPUDevice,
  picture: Picture,
  matte?: string,
): Picture {
  const small = scaledPicture(device, picture, thumbnailSizeOf(picture));
  if (!matte) return small;
  const [r, g, b] = rgbOfHex(matte);
  const ground = emptyPicture(device, small.width, small.height, [
    r / 255,
    g / 255,
    b / 255,
    1,
  ]);
  const out = blendPictures(device, ground, small, 100, 'source-over', true);
  closePicture(device, ground);
  closePicture(device, small);
  return out;
}
