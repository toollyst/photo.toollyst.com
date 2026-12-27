import { bent } from '../../render/bent';
import { liquifyField } from '../../render/liquify';
import type { LayerRenderer } from '../define';
import type { liquify } from './spec';

/** The picture under the layer, moved by the strokes' field. */
export const renderLiquify: LayerRenderer<typeof liquify.props> = (
  input,
  { strokes, ...rules },
  { check },
) => {
  const field = liquifyField(strokes, input.width, input.height, rules);
  return field ? bent(input, field, rules, check) : input;
};
