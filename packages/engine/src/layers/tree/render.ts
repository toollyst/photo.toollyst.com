import { placeContext } from '../../core/place/placement';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
import type { tree } from './spec';
import { treeVector } from './vector';

/** An overlay: the tree in its box. */
export const renderTree: LayerRenderer<typeof tree.props> = (input, props) => {
  const [canvas, context] = createCanvas(input.width, input.height);
  placeContext(context, props.placement, input);
  paintMarks(context, treeVector.draw(props, input).marks);
  return canvas;
};
