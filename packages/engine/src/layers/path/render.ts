import { placeContext } from '../../core/placement';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
import type { path } from './spec';
import { pathVector } from './vector';

/** An overlay: the path in its box, turned with it, filled and outlined. */
export const renderPath: LayerRenderer<typeof path.props> = (input, props) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  placeContext(ctx, props.placement, input);
  paintMarks(ctx, pathVector.draw(props, input).marks);
  return canvas;
};
