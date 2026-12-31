import { placeContext } from '../../core/place/placement';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
import type { livePaint } from './spec';
import { livePaintVector } from './vector';

/** An overlay: the faces and edges in their box, as the vectors draw them. */
export const renderLivePaint: LayerRenderer<typeof livePaint.props> = (
  input,
  props,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  placeContext(ctx, props.placement, input);
  paintMarks(ctx, livePaintVector.draw(props, input).marks);
  return canvas;
};
