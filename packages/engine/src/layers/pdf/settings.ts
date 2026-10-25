import type { PropsOf } from '../../schema';
import type { PdfSettings } from '../define';
import type { pdf } from './spec';

/** The PDF the output is also saved as (both engines). */
export const pdfOf = (props: PropsOf<typeof pdf.props>): PdfSettings => ({
  photos: props.photos,
  size: props.size,
  orientation: props.orientation,
  margin: props.margin,
  quality: props.quality,
  ...(props.ppi > 0 ? { ppi: props.ppi } : {}),
});
