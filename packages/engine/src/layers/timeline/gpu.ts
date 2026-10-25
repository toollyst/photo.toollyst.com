import type { GpuRenderer } from '../../render/gpu/renderer';
import type { timeline } from './spec';

/* Worker only. The video is made when it is saved (`render.ts`); the picture passes through. */
export const gpuTimeline: GpuRenderer<typeof timeline.props> = (input) => input;
