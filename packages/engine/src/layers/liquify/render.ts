import { createCanvas } from '../../render/canvas';
import { displacePixels, liquifyField } from '../../render/strokes/liquify';
import type { LayerRenderer } from '../define';
import type { liquify } from './spec';

/** The picture under the layer, moved by the strokes' field. */
export const renderLiquify: LayerRenderer<typeof liquify.props> = (
  input,
  props,
) => {
  const field = liquifyField(props.strokes, input.width, input.height);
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
