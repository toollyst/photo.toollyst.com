import { fitAspect, parseAspect, pixelRect } from '../../core/geometry';
import { framedPicture } from '../../render/gpu/frame';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { crop } from './spec';

/*
 * Worker only. Crop on the GPU (`render.ts`): the same whole-pixel box,
 * its pixels as they are.
 */

export const gpuCrop: GpuRenderer<typeof crop.props> = (
  input,
  props,
  { device },
) => {
  const r = pixelRect(
    fitAspect(props.area, parseAspect(props.aspect), input),
    input,
  );
  if (r.width === input.width && r.height === input.height) return input;
  return framedPicture(device, input, r, { at: { x: -r.x, y: -r.y } });
};
