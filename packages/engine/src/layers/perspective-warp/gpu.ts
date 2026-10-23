import { perspectiveWarpMap, warpPlanes } from '../../filters/perspective-warp';
import { remappedPicture } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { perspectiveWarp } from './spec';

/*
 * Worker only. Perspective Warp on the GPU (`render.ts`): the same map
 * (`perspectiveWarpMap`), the picture read through it in floats.
 */

export const gpuPerspectiveWarp: GpuRenderer<typeof perspectiveWarp.props> = (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const map = perspectiveWarpMap(
    warpPlanes(props.planes, props.warped, width, height),
    width,
    height,
  );
  if (!map) return input;
  // The map's places are pixels' corners; the reading's, their centers.
  for (let i = 0; i < map.length; i++) map[i] -= 0.5;
  return remappedPicture(device, input, map, 'clear');
};
