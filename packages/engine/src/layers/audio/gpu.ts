import type { GpuRenderer } from '../../render/gpu/renderer';
import type { audio } from './spec';

/* Worker only. The sound is mixed when the video is saved (`render.ts`); the picture passes through. */
export const gpuAudio: GpuRenderer<typeof audio.props> = (input) => input;
