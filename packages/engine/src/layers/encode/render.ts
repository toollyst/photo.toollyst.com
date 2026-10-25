import type { LayerRenderer } from '../define';
import { outputOf } from './settings';
import type { encode } from './spec';

export const renderEncode: LayerRenderer<typeof encode.props> = (
  input,
  props,
  context,
) => {
  context.output = outputOf(props);
  return input;
};
