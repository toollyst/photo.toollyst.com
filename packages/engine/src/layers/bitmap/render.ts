import { placementBox } from '../../core/geometry';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { bitmap } from './spec';

/** Within this many pixels, the box is the pixels' own size: drawn as they are. */
const SAME = 0.05;

export const renderBitmap: LayerRenderer<typeof bitmap.props> = async (
  input,
  props,
  context,
) => {
  if (!props.asset) throw new Error('This layer has no pixels.');
  const pixels = await context.asset(props.asset);
  if (!pixels) throw new Error('This layer’s pixels are missing.');
  const [canvas, ctx] = createCanvas(input.width, input.height);
  const box = placementBox(props.placement, input);
  const left = box.cx - box.width / 2;
  const top = box.cy - box.height / 2;
  // Where nothing moved them (just merged, at full size), the pixels land on
  // whole pixels at their own size, so the picture stays exactly the same.
  if (
    box.angle === 0 &&
    Math.abs(box.width - pixels.width) < SAME &&
    Math.abs(box.height - pixels.height) < SAME
  ) {
    ctx.drawImage(pixels, Math.round(left), Math.round(top));
    return canvas;
  }
  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.angle);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(pixels, -box.width / 2, -box.height / 2, box.width, box.height);
  return canvas;
};
