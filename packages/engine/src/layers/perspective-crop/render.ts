import { parseAspect } from '../../core/place/geometry';
import {
  perspectiveCrop,
  quadOf,
  straightenedSize,
} from '../../filters/perspective';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { perspectiveCrop as spec } from './spec';

export const renderPerspectiveCrop: LayerRenderer<typeof spec.props> = (
  input,
  { top, bottom, aspect },
) => {
  const { width, height } = input;
  const quad = quadOf(top, bottom, width, height);
  const size = straightenedSize(quad, parseAspect(aspect));
  const [, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const source = context.getImageData(0, 0, width, height);
  const out = perspectiveCrop(
    { data: source.data, width, height },
    quad,
    size.width,
    size.height,
  );
  if (!out)
    throw new Error('The four corners don’t make a shape to straighten.');
  const [canvas, ctx] = createCanvas(out.width, out.height);
  const image = ctx.createImageData(out.width, out.height);
  image.data.set(out.data);
  ctx.putImageData(image, 0, 0);
  return canvas;
};
