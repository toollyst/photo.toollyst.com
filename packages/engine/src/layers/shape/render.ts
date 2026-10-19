import { placeContext } from '../../core/placement';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
import type { shape } from './spec';
import { shapeVector } from './vector';

/** An overlay: the shape in its box, turned with it, as its vectors say. */
export const renderShape: LayerRenderer<typeof shape.props> = (
  input,
  props,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  placeContext(ctx, props.placement, input);
  paintMarks(ctx, shapeVector.draw(props, input).marks);
  return canvas;
};
