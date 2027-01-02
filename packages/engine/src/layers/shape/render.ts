import { placeContext } from '../../core/place/placement';
import { createCanvas } from '../../render/canvas';
import { brushArtOf } from '../brushes';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
import { sayIfFreeformSlow } from '../radial-fill';
import type { shape } from './spec';
import { shapeVector } from './vector';

/** An overlay: the shape in its box, turned with it, as its vectors say. */
export const renderShape: LayerRenderer<typeof shape.props> = async (
  input,
  props,
  context,
) => {
  const [canvas, ctx] = context.onto
    ? [context.onto.canvas as OffscreenCanvas, context.onto]
    : createCanvas(input.width, input.height);
  placeContext(ctx, props.placement, input);
  sayIfFreeformSlow(props, context.status);
  const art = await brushArtOf(props, context.art, context.asset);
  const { marks } = shapeVector.draw(props, input, undefined, art);
  paintMarks(ctx, marks, !!context.onto);
  return canvas;
};
