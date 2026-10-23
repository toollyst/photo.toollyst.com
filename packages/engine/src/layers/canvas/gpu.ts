import { rgbaOf } from '../../render/gpu/color';
import { framedPicture } from '../../render/gpu/frame';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { anchorShare } from '../options';
import type { canvas } from './spec';

/*
 * Worker only. Canvas Size on the GPU (`render.ts`): the picture at its
 * anchor, unscaled, on a canvas of the size asked, new space in its color.
 */

export const gpuCanvas: GpuRenderer<typeof canvas.props> = (
  input,
  props,
  { device, scale },
) => {
  const width = Math.max(1, Math.round(props.width * scale));
  const height = Math.max(1, Math.round(props.height * scale));
  if (width === input.width && height === input.height) return input;
  const share = anchorShare(props.anchor);
  return framedPicture(
    device,
    input,
    { width, height },
    {
      at: {
        x: Math.round((width - input.width) * share.x),
        y: Math.round((height - input.height) * share.y),
      },
      background: rgbaOf(props.color),
    },
  );
};
