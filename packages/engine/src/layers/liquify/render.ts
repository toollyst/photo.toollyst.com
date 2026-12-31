import { bent } from '../../render/bent';
import { taken } from '../../render/breath';
import { liquifySteps } from '../../render/strokes/liquify';
import type { LayerRenderer } from '../define';
import type { liquify } from './spec';

/** The picture under the layer, moved by the strokes' field. */
export const renderLiquify: LayerRenderer<typeof liquify.props> = async (
  input,
  { strokes, ...rules },
  { check },
) => {
  const { width, height } = input;
  const field = await taken(liquifySteps(strokes, width, height, rules), () => {
    check();
    return true;
  });
  return field ? bent(input, field, rules, check) : input;
};
