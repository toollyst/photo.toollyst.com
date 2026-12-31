import { rgbOfHex } from '../../core/color/color-space';
import type { Rect, Size } from '../../core/types';
import {
  previewScaleOf,
  scaledSize,
  thumbnailSizeOf,
} from '../screen/copy-sizes';
import { blendPictures } from './blend';
import { emptyPicture } from './empty';
import { closePicture, type Picture } from './picture';
import { mappedPicture, shrinkPicture } from './resample';

/*
 * Worker only. A picture's smaller copies on the GPU: the preview a large
 * photo is computed on first (`previews.ts`'s proxy), the thumbnail
 * (`encode.ts`'s `thumbnailOf`), a part fit to a side (a frame for the
 * screen, what an agent measures). Made smaller, each pixel is the exact
 * mean of what it covers (`shrinkPicture`, premultiplied): no edge goes
 * softer or harder than the picture has it, at any ratio. Read from
 * halves instead (`mappedPicture`'s chain, two blended), a hard edge
 * strays 35 levels from that mean between the halves, and the chain
 * takes 512 MB and three times as long on a 24 MP photo (173 ms against
 * 59 ms, docs/high-bit-pipeline.md §5 P1). A part made larger is drawn by
 * `mappedPicture` (bicubic). Sizes from `copy-sizes.ts`, the same as the
 * 8-bit engine's.
 */

const wholeOf = (picture: Picture): Rect => ({
  x: 0,
  y: 0,
  width: picture.width,
  height: picture.height,
});

/**
 * `box` of the picture (pixels, all of it by default; its edges anywhere
 * inside it) drawn at `size`: by the exact area mean when no larger than
 * the box, else bicubically. A new picture; `picture` is left to the
 * caller.
 */
export function scaledPicture(
  device: GPUDevice,
  picture: Picture,
  size: Size,
  box: Rect = wholeOf(picture),
): Picture {
  if (size.width <= box.width && size.height <= box.height) {
    return shrinkPicture(device, picture, size.width, size.height, box);
  }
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
  const out = mattedPicture(device, small, matte);
  closePicture(device, small);
  return out;
}

/**
 * The picture over `matte` (`#rrggbb`), opaque: what a JPEG output fills
 * behind transparency, put in floats before the picture leaves for 8
 * bits. A new picture; `picture` is left to the caller.
 */
export function mattedPicture(
  device: GPUDevice,
  picture: Picture,
  matte: string,
): Picture {
  const [r, g, b] = rgbOfHex(matte);
  const ground = emptyPicture(device, picture.width, picture.height, [
    r / 255,
    g / 255,
    b / 255,
    1,
  ]);
  const out = blendPictures(device, ground, picture, 100, 'source-over', true);
  closePicture(device, ground);
  return out;
}
