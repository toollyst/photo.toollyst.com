import type { GpuRenderer } from '../../render/gpu/renderer';
import type { animation } from './spec';

/* Worker only. The frames are drawn when the animation is saved (`render.ts`); the picture passes through. */
export const gpuAnimation: GpuRenderer<typeof animation.props> = (input) =>
  input;
