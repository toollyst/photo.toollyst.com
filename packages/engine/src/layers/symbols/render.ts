import { placeContext } from '../../core/place/placement';
import { createCanvas } from '../../render/canvas';
import { brushArtOf } from '../brushes';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
import type { symbols } from './spec';
import { symbolsVector } from './vector';

/** An overlay: the copies in the set's box, as its vectors say. */
export const renderSymbols: LayerRenderer<typeof symbols.props> = async (
  input,
  props,
  context,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  if (!props.brushArt) throw new Error('This symbol set copies no layer.');
  placeContext(ctx, props.placement, input);
  const art = await brushArtOf(props, context.art);
  paintMarks(ctx, symbolsVector.draw(props, input, undefined, art).marks);
  return canvas;
};
