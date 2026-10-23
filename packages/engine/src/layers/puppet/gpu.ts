import { type PuppetMode, pinsOf, puppetField } from '../../filters/puppet';
import { KEEP, remappedPicture } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { fieldMap } from '../../render/liquify';
import type { puppet } from './spec';

/*
 * Worker only. Puppet Warp on the GPU (`render.ts`): the pins' field read
 * as `displacePixels` reads it (`fieldMap`), the picture through it in
 * floats.
 */

export const gpuPuppet: GpuRenderer<typeof puppet.props> = (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  // Low reach weighs near pins most: the weight's power is its inverse.
  const field = puppetField(
    pinsOf(props.pins),
    width,
    height,
    String(props.mode) as PuppetMode,
    1 / props.reach,
  );
  if (!field) return input;
  return remappedPicture(
    device,
    input,
    fieldMap(field, width, height, KEEP),
    'hold',
  );
};
