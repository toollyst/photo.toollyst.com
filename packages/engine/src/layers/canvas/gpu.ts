import { rgbaOf } from '../../render/gpu/color';
import { framedPicture } from '../../render/gpu/frame';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { type canvas, canvasPlaceAt, canvasSizeAt } from './spec';

/*
 * Worker only. Canvas Size on the GPU (`render.ts`): the picture at its
 * anchor, unscaled, on a canvas of the size asked, new space in its color.
 */

export const gpuCanvas: GpuRenderer<typeof canvas.props> = (
  input,
  props,
  { device, scale },
) => {
  const { width, height } = canvasSizeAt(props, scale);
  const at = canvasPlaceAt(props, input, scale);
  if (width === input.width && height === input.height && !at.x && !at.y) {
    return input;
  }
  return framedPicture(
    device,
    input,
    { width, height },
    { at, background: rgbaOf(props.color) },
  );
};
