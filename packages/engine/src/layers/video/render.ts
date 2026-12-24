import { renderBitmap } from '../bitmap/render';
import type { LayerRenderer } from '../define';
import type { video } from './spec';

/** The frame it shows now, drawn as Pixels are. */
export const renderVideo: LayerRenderer<typeof video.props> = (
  input,
  props,
  context,
) => {
  if (!props.asset) throw new Error('This video has no frame yet.');
  return renderBitmap(
    input,
    { asset: props.asset, placement: props.placement, hdr: false },
    context,
  );
};
