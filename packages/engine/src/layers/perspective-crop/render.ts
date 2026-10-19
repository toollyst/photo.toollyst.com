import { parseAspect } from '../../core/geometry';
import {
  perspectiveCrop,
  type Quad,
  straightSize,
} from '../../filters/perspective';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { perspectiveCrop as spec } from './spec';

export const renderPerspectiveCrop: LayerRenderer<typeof spec.props> = (
  input,
  { top, bottom, aspect },
) => {
  const { width, height } = input;
  const quad: Quad = [
    [top.x1 * width, top.y1 * height],
    [top.x2 * width, top.y2 * height],
    [bottom.x2 * width, bottom.y2 * height],
    [bottom.x1 * width, bottom.y1 * height],
  ];
  const natural = straightSize(quad);
  const ratio = parseAspect(aspect);
  // A set ratio keeps the corners' area.
  const size = ratio
    ? {
        width: Math.max(
          1,
          Math.round(Math.sqrt(natural.width * natural.height * ratio)),
        ),
        height: Math.max(
          1,
          Math.round(Math.sqrt((natural.width * natural.height) / ratio)),
        ),
      }
    : natural;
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
