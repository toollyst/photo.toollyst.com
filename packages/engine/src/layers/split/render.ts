import type { LayerRenderer } from '../define';
import { splitOf } from './settings';
import type { split } from './spec';

export const renderSplit: LayerRenderer<typeof split.props> = (
  input,
  props,
  context,
) => {
  context.split = splitOf(props);
  return input;
};
