import { KEEP, remappedPicture } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { fieldMap } from '../../render/liquify';
import { bodyField } from './field';
import type { body } from './spec';

/*
 * Worker only. Body shape on the GPU (`render.ts`): the body's field read
 * as `displacePixels` reads it (`fieldMap`), the picture through it in
 * floats, as Liquify's field is (`layers/liquify/gpu.ts`).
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
  return remappedPicture(
    device,
    input,
    fieldMap(field, width, height, KEEP),
    'hold',
  );
};
