import { placeContext } from '../../core/place/placement';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
import type { pictureFrame } from './spec';
import { frameVector } from './vector';

/** An overlay: the frame round its box. */
export const renderPictureFrame: LayerRenderer<typeof pictureFrame.props> = (
  input,
  props,
) => {
  const [canvas, context] = createCanvas(input.width, input.height);
  placeContext(context, props.placement, input);
  paintMarks(context, frameVector.draw(props, input).marks);
  return canvas;
};
