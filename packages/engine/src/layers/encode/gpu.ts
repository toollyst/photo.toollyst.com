import type { GpuRenderer } from '../../render/gpu/renderer';
import { outputOf } from './settings';
import type { encode } from './spec';

/* Worker only. How the result is encoded: a setting carried on (`render.ts`); the picture passes through. */
export const gpuEncode: GpuRenderer<typeof encode.props> = (
  input,
  props,
  context,
) => {
  context.output = outputOf(props);
  return input;
};
