import { fieldRemappedPicture } from '../../render/gpu/field';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { liquifyField } from '../../render/strokes/liquify';
import type { liquify } from './spec';

/*
 * Worker only. Liquify on the GPU (`render.ts`): the strokes' field, read
 * as `displacePixels` reads it (`field.ts`), the picture through it in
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
  return fieldRemappedPicture(device, input, field);
};
