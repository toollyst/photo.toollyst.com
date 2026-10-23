import { isPlainWideAngle, wideAngleMap } from '../../filters/wide-angle';
import { remappedPicture } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { type wideAngle, wideAngleSettings } from './spec';

/*
 * Worker only. Adaptive Wide Angle on the GPU (`render.ts`): the same map
 * (`wideAngleMap`), the picture read through it in floats.
 */

export const gpuWideAngle: GpuRenderer<typeof wideAngle.props> = (
  input,
  props,
  { device },
) => {
  const settings = wideAngleSettings(props);
  if (isPlainWideAngle(settings)) return input;
  const map = wideAngleMap(settings, input.width, input.height);
  // The map's places are pixels' corners; the reading's, their centers.
  for (let i = 0; i < map.length; i++) map[i] -= 0.5;
  return remappedPicture(device, input, map, 'clear');
};
