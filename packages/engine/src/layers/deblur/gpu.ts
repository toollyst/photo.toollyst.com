import type { GpuRenderer } from '../../render/gpu/renderer';
import { redrawnOnGpu } from '../../render/models/redraw/redrawn-gpu';
import { DEBLURRER, passesFor } from './model';
import type { deblur, Shake } from './spec';

/** Worker only. Shake reduction on the GPU (`render.ts`). */
export const gpuDeblur: GpuRenderer<typeof deblur.props> = (
  input,
  { strength, shake },
  context,
) =>
  redrawnOnGpu(
    {
      model: DEBLURRER,
      amount: strength / 100,
      passes: passesFor(shake as Shake, context.scale),
    },
    input,
    context,
  );
