import { type TrimBy, trimBoxOfFloats } from '../../core/trim';
import { framedPicture } from '../../render/gpu/frame';
import { floatsOf } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { trim } from './spec';

/*
 * Worker only. Trim on the GPU (`render.ts`): the same box, found on the
 * picture's own floats (`trimBoxOfFloats`): within half a level of 255 is
 * the same, so a resample's float noise is never kept.
 */

export const gpuTrim: GpuRenderer<typeof trim.props> = async (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const floats = await floatsOf(device, input);
  const box = trimBoxOfFloats(floats, width, height, props.by as TrimBy, props);
  if (!box) return input;
  return framedPicture(device, input, box, { at: { x: -box.x, y: -box.y } });
};
