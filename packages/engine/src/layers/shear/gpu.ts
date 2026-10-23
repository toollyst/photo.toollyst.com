import { shearCurve } from '../../filters/displace';
import { remappedPicture } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { shear } from './spec';

/*
 * Worker only. Shear on the GPU (`render.ts`, `shearPixels`): each row
 * moved across along the same curve, read between pixels in floats, what
 * is left uncovered wrapped round or repeated from the edge.
 */

export const gpuShear: GpuRenderer<typeof shear.props> = (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const across = shearCurve(props.top, props.middle, props.bottom, width);
  const map = new Float32Array(width * height * 2);
  for (let y = 0; y < height; y++) {
    const dx = across(height > 1 ? y / (height - 1) : 0);
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 2;
      map[o] = x - dx;
      map[o + 1] = y;
    }
  }
  return remappedPicture(
    device,
    input,
    map,
    props.edges === 'repeat' ? 'hold' : 'wrap',
  );
};
