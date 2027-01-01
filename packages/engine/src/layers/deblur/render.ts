import { redrawn } from '../../render/models/redraw/redrawn';
import type { LayerRenderer } from '../define';
import { DEBLURRER, passesFor } from './model';
import type { deblur, Shake } from './spec';

/** The picture with its shake taken out by the model, mixed with the picture as it was by `strength`. */
export const renderDeblur: LayerRenderer<typeof deblur.props> = (
  input,
  { strength, shake },
  context,
) =>
  redrawn(
    {
      model: DEBLURRER,
      amount: strength / 100,
      passes: passesFor(shake as Shake, context.scale),
    },
    input,
    context,
  );
