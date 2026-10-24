import { placementBox } from '../../core/geometry';
import { isDistorted } from '../../core/placement';
import { windowOf } from '../../render/gpu/gather';
import { closePicture, pictureOfBitmap } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { placedPicture } from '../../render/gpu/resample';
import type { bitmap } from './spec';

/** Within this many pixels, the box is the pixels' own size: drawn as they are (`render.ts`). */
const SAME = 0.05;

/*
 * Worker only. Pixels in a box on the GPU (`render.ts`): where nothing
 * moved them (just merged, at full size) on whole pixels at their own
 * size, unchanged; else moved, scaled, turned, slanted, flipped or bent
 * by the box as a picture is placed (`placedPicture`: bicubic where
 * enlarged, its halves where shrunk), in floats. An overlay.
 */
export const gpuBitmap: GpuRenderer<typeof bitmap.props> = async (
  input,
  props,
  { device, asset },
) => {
  if (!props.asset) throw new Error('This layer has no pixels.');
  const pixels = asset ? await asset(props.asset) : null;
  if (!pixels) throw new Error('This layer’s pixels are missing.');
  const { placement } = props;
  const picture = pictureOfBitmap(device, pixels);
  try {
    const box = placementBox(placement, input);
    if (
      !isDistorted(placement) &&
      box.angle === 0 &&
      !placement.flipX &&
      !placement.flipY &&
      !placement.skewX &&
      !placement.skewY &&
      Math.abs(box.width - pixels.width) < SAME &&
      Math.abs(box.height - pixels.height) < SAME
    ) {
      const left = Math.round(box.cx - box.width / 2);
      const top = Math.round(box.cy - box.height / 2);
      return windowOf(device, picture, -left, -top, input.width, input.height);
    }
    return placedPicture(device, picture, placement, input);
  } finally {
    closePicture(device, picture);
  }
};
