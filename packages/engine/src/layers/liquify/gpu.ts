import { KEEP, remappedPicture } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { fieldMap, liquifyField } from '../../render/liquify';
import type { liquify } from './spec';

/*
 * Worker only. Liquify on the GPU (`render.ts`): the strokes' field read
 * as `displacePixels` reads it (`fieldMap`), the picture through it in
 * floats.
 */

export const gpuLiquify: GpuRenderer<typeof liquify.props> = (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const field = liquifyField(props.strokes, width, height);
  if (!field) return input;
  return remappedPicture(
    device,
    input,
    fieldMap(field, width, height, KEEP),
    'hold',
  );
};
