import type { LayerRenderer } from '../define';
import { pdfOf } from './settings';
import type { pdf } from './spec';

export const renderPdf: LayerRenderer<typeof pdf.props> = (
  input,
  props,
  context,
) => {
  context.pdf = pdfOf(props);
  return input;
};
