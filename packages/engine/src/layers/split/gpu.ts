import type { GpuRenderer } from '../../render/gpu/renderer';
import { splitOf } from './settings';
import type { split } from './spec';

/* Worker only. The grid the output is cut into: a setting carried on (`render.ts`); the picture passes through. */
export const gpuSplit: GpuRenderer<typeof split.props> = (
  input,
  props,
  context,
) => {
  context.split = splitOf(props);
  return input;
};
