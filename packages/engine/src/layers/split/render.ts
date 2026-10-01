import type { LayerRenderer } from '../define';
import type { split } from './spec';

export const renderSplit: LayerRenderer<typeof split.props> = (
  input,
  props,
  context,
) => {
  context.split = {
    columns: Math.round(props.columns),
    rows: Math.round(props.rows),
  };
  return input;
};
