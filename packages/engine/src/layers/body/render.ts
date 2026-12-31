import { createCanvas } from '../../render/canvas';
import { displacePixels } from '../../render/strokes/liquify';
import type { LayerRenderer } from '../define';
import { bodyField } from './field';
import type { body } from './spec';

/** The picture under the layer, the body moved by its settings. */
export const renderBody: LayerRenderer<typeof body.props> = (input, props) => {
  const { points, ...shape } = props;
  const { width, height } = input;
  const field = bodyField(points, shape, width, height);
  if (!field) return input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, width, height);
  const out = new ImageData(width, height);
  displacePixels(image, field, out.data);
  context.putImageData(out, 0, 0);
  return canvas;
};
