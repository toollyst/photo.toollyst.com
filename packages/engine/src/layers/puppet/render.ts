import { type PuppetMode, pinsOf, puppetField } from '../../filters/puppet';
import { createCanvas } from '../../render/canvas';
import { displacePixels } from '../../render/strokes/liquify';
import type { LayerRenderer } from '../define';
import type { puppet } from './spec';

/** The picture under the layer, bent by the pins. */
export const renderPuppet: LayerRenderer<typeof puppet.props> = (
  input,
  props,
) => {
  // Low reach weighs near pins most: the weight's power is its inverse.
  const field = puppetField(
    pinsOf(props.pins),
    input.width,
    input.height,
    String(props.mode) as PuppetMode,
    1 / props.reach,
  );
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
