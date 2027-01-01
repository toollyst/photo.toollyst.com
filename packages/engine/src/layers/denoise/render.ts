import { redrawn } from '../../render/models/redraw/redrawn';
import type { LayerRenderer } from '../define';
import { DENOISER } from './model';
import type { denoise } from './spec';

/** The picture with its noise taken out by the model, mixed with the picture as it was by `strength`. */
export const renderDenoise: LayerRenderer<typeof denoise.props> = (
  input,
  { strength },
  context,
) =>
  redrawn(
    { model: DENOISER, amount: strength / 100, passes: [1] },
    input,
    context,
  );
