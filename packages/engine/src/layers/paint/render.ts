import { createCanvas } from '../../render/canvas';
import { paintStrokes } from '../../render/mask';
import type { LayerRenderer } from '../define';
import type { paint } from './spec';

export const renderPaint: LayerRenderer<typeof paint.props> = (
  input,
  props,
) => {
  const [canvas, context] = createCanvas(input.width, input.height);
  paintStrokes(context, props.strokes, input.width, input.height);
  return canvas;
};
