import { placeContext } from '../../core/place/placement';
import { createCanvas } from '../../render/canvas';
import { brushArtOf } from '../brushes';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
import { sayIfFreeformSlow } from '../radial-fill';
import type { path } from './spec';
import { pathVector } from './vector';

/** An overlay: the path in its box, turned with it, filled and outlined. */
export const renderPath: LayerRenderer<typeof path.props> = async (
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
  const { marks } = pathVector.draw(props, input, undefined, art);
  paintMarks(ctx, marks, !!context.onto);
  return canvas;
};
