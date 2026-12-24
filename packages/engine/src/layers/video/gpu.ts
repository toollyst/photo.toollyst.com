import type { GpuRenderer } from '../../render/gpu/renderer';
import { gpuBitmap } from '../bitmap/gpu';
import type { video } from './spec';

/* Worker only. The frame it shows now, placed as Pixels are (`render.ts`, `bitmap/gpu.ts`). An overlay. */
export const gpuVideo: GpuRenderer<typeof video.props> = (
  input,
  props,
  context,
) => {
  if (!props.asset) throw new Error('This video has no frame yet.');
  return gpuBitmap(
    input,
    { asset: props.asset, placement: props.placement, hdr: false },
    context,
  );
};
