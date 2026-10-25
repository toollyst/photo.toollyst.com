import type { GpuRenderer } from '../../render/gpu/renderer';
import { pdfOf } from './settings';
import type { pdf } from './spec';

/* Worker only. The PDF the output is also saved as: a setting carried on (`render.ts`); the picture passes through. */
export const gpuPdf: GpuRenderer<typeof pdf.props> = (
  input,
  props,
  context,
) => {
  context.pdf = pdfOf(props);
  return input;
};
