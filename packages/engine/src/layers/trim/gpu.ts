import { type TrimBy, trimBox } from '../../core/trim';
import { framedPicture } from '../../render/gpu/frame';
import { floatsOf } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { trim } from './spec';

/*
 * Worker only. Trim on the GPU (`render.ts`): the same box (`trimBox`),
 * found on the picture's own floats, so a color that differs from the
 * corner's by less than a level of 255 still counts.
 */

export const gpuTrim: GpuRenderer<typeof trim.props> = async (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const floats = await floatsOf(device, input);
  // Clear is clear whatever color it hides, as a canvas reads it.
  for (let i = 0; i < floats.length; i += 4) {
    if (floats[i + 3] === 0) floats.fill(0, i, i + 3);
  }
  const box = trimBox(floats, width, height, props.by as TrimBy, props);
  if (!box) return input;
  return framedPicture(device, input, box, { at: { x: -box.x, y: -box.y } });
};
