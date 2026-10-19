import { isWholeFrame } from '../../core/placement';
import { toBitmap } from '../../render/canvas';
import { drawPlaced } from '../../render/placed';
import type { LayerRenderer } from '../define';
import type { instance } from './spec';

export const renderInstance: LayerRenderer<typeof instance.props> = async (
  input,
  props,
  context,
) => {
  if (!props.of) throw new Error('This instance draws no layer.');
  const drawn = await context.layer(props.of);
  if (!drawn) throw new Error('The layer this instance draws is gone.');
  if (isWholeFrame(props.placement)) return drawn;
  try {
    return toBitmap(drawPlaced(drawn, props.placement, input));
  } finally {
    drawn.close();
  }
};
