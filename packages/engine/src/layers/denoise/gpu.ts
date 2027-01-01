import type { GpuRenderer } from '../../render/gpu/renderer';
import { redrawnOnGpu } from '../../render/models/redraw/redrawn-gpu';
import { DENOISER } from './model';
import type { denoise } from './spec';

/** Worker only. Reduce noise on the GPU (`render.ts`). */
export const gpuDenoise: GpuRenderer<typeof denoise.props> = (
  input,
  { strength },
  context,
) =>
  redrawnOnGpu(
    { model: DENOISER, amount: strength / 100, passes: [1] },
    input,
    context,
  );
