import { fieldRemappedPicture } from '../../render/gpu/field-remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { bodyField } from './field';
import type { body } from './spec';

/*
 * Worker only. Body shape on the GPU (`render.ts`): the picture read
 * through the body's field in floats, as `displacePixels` reads it, the
 * field itself read on the GPU (`fieldRemappedPicture`).
 */

export const gpuBody: GpuRenderer<typeof body.props> = (
  input,
  props,
  { device },
) => {
  const { points, ...shape } = props;
  const { width, height } = input;
  const field = bodyField(points, shape, width, height);
  if (!field) return input;
  return fieldRemappedPicture(device, input, field);
};
