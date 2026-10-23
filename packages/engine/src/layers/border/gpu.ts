import { createCanvas } from '../../render/canvas';
import { rgbaOf } from '../../render/gpu/color';
import { framedPicture } from '../../render/gpu/frame';
import {
  closePicture,
  type Picture,
  pictureOfBitmap,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { type border, borderLayout } from './spec';

/*
 * Worker only. Border on the GPU (`render.ts`): the picture unscaled on a
 * larger canvas over the border's color, the rounded corners' shape drawn
 * by the canvas (its coverage, as the 8-bit border clips to it) and the
 * colors mixed in floats.
 */

export const gpuBorder: GpuRenderer<typeof border.props> = (
  input,
  props,
  { device },
) => {
  const layout = borderLayout(input, props);
  if (!layout) return input;
  const { width, height, radius } = layout;
  let clip: Picture | null = null;
  if (radius > 0) {
    const [shape, context] = createCanvas(width, height);
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.roundRect(0, 0, width, height, radius);
    context.fill();
    clip = pictureOfBitmap(device, shape);
    shape.width = 0;
  }
  const out = framedPicture(
    device,
    input,
    { width, height },
    {
      at: { x: layout.x, y: layout.y },
      background: rgbaOf(props.color),
      clip,
    },
  );
  if (clip) closePicture(device, clip);
  return out;
};
