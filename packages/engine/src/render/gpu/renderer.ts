import type { PropSchema, PropsOf } from '../../schema';
import type { Picture } from './picture';

/*
 * Worker only. What a layer computes on the GPU: its input picture and
 * settings in, a new picture out (or the input itself when it changes
 * nothing). The layer's `gpu.ts` holds it; `layers/gpu-renderers.ts` lists
 * them, as `renderers.ts` lists the 8-bit ones until the engine moves.
 */

export type GpuContext = {
  device: GPUDevice;
  /** Pixels of this picture per pixel of the full-size one (`RenderContext.scale`). */
  scale: number;
  /** Tells the user what a slow layer is doing. */
  status: (message: string) => void;
};

export type GpuRenderer<S extends PropSchema> = (
  input: Picture,
  props: PropsOf<S>,
  context: GpuContext,
) => Picture | Promise<Picture>;
