import type { LayerRenderer } from '../define';
import type { pdf } from './spec';

export const renderPdf: LayerRenderer<typeof pdf.props> = (
  input,
  props,
  context,
) => {
  context.pdf = {
    photos: props.photos,
    size: props.size,
    orientation: props.orientation,
    margin: props.margin,
    quality: props.quality,
    ...(props.ppi > 0 ? { ppi: props.ppi } : {}),
  };
  return input;
};
