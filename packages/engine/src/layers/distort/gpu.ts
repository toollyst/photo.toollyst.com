import { type DistortMethod, distortMap } from '../../filters/distort';
import { KEEP, remappedPicture } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { distort } from './spec';

/*
 * Worker only. The Distort filters on the GPU (`render.ts`): the same
 * inverse map (`distortMap`), the picture read through it in floats, the
 * edges held.
 */

export const gpuDistort: GpuRenderer<typeof distort.props> = (
  input,
  props,
  { device },
) =>
  remappedPicture(
    device,
    input,
    distortMap(
      input.width,
      input.height,
      {
        method: props.method as DistortMethod,
        amount: props.amount,
        angle: props.angle,
        waves: props.waves,
        height: props.height,
      },
      KEEP,
    ),
    'hold',
  );
