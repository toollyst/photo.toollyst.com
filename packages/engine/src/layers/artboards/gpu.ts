import type { GpuRenderer } from '../../render/gpu/renderer';
import { artboardsOf } from './settings';
import type { artboards } from './spec';

/* Worker only. Hands on the pages, in pixels of this picture (`render.ts`); the picture passes through. */
export const gpuArtboards: GpuRenderer<typeof artboards.props> = (
  input,
  props,
  context,
) => {
  context.artboards = artboardsOf(props, context.scale);
  return input;
};
