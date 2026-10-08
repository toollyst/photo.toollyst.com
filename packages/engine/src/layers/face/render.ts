import { createCanvas } from '../../render/canvas';
import { displacePixels } from '../../render/liquify';
import type { LayerRenderer } from '../define';
import { faceField } from './field';
import type { face } from './spec';

/** The picture under the layer, with the face moved by its settings. */
export const renderFace: LayerRenderer<typeof face.props> = (input, props) => {
  const { points, ...shape } = props;
  const field = faceField(points, shape, input.width, input.height);
  if (!field) return input;
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const out = new ImageData(canvas.width, canvas.height);
  displacePixels(
    { data: image.data, width: image.width, height: image.height },
    field,
    out.data,
  );
  context.putImageData(out, 0, 0);
  return canvas;
};
