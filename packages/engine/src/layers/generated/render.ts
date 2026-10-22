import { renderBitmap } from '../bitmap/render';
import type { LayerRenderer } from '../define';
import type { generated } from './spec';

/** The variation shown, drawn in its box as Pixels are. */
export const renderGenerated: LayerRenderer<typeof generated.props> = (
  input,
  props,
  context,
) => {
  const { variants } = props;
  const asset =
    variants[Math.min(variants.length, Math.max(1, props.variant)) - 1];
  if (!asset) throw new Error('This layer has nothing made yet.');
  return renderBitmap(
    input,
    { ...props, asset } as Parameters<typeof renderBitmap>[1],
    context,
  );
};
