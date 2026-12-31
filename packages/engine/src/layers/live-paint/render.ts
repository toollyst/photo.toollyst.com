import { placeContext } from '../../core/place/placement';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
import { faceArtOf } from './fills';
import type { livePaint } from './spec';
import { livePaintVector } from './vector';

/** An overlay: the faces and edges in their box, as the vectors draw them. */
export const renderLivePaint: LayerRenderer<typeof livePaint.props> = async (
  input,
  props,
  context,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  placeContext(ctx, props.placement, input);
  const art = await faceArtOf(props, context.art, context.asset);
  paintMarks(ctx, livePaintVector.draw(props, input, undefined, art).marks);
  return canvas;
};
