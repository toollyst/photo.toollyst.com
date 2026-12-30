import { createCanvas, fillBackground } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { type canvas, canvasPlaceAt, canvasSizeAt } from './spec';

/**
 * A canvas of the size asked (scaled with a preview) with the picture at
 * its anchor, unscaled: cut where the canvas is smaller, with new space
 * around it where larger.
 */
export const renderCanvas: LayerRenderer<typeof canvas.props> = (
  input,
  props,
  { scale },
) => {
  const { width, height } = canvasSizeAt(props, scale);
  const { x, y } = canvasPlaceAt(props, input, scale);
  if (width === input.width && height === input.height && !x && !y) {
    return input;
  }
  const [output, context] = createCanvas(width, height);
  fillBackground(context, props.color);
  context.drawImage(input, x, y);
  return output;
};
