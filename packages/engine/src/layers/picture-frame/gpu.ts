import { drawnPicture } from '../../render/gpu/paint/drawing';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { drawMarks, placeTransform } from '../paint-ops';
import type { pictureFrame } from './spec';
import { frameVector } from './vector';

/* Worker only. Its outlines on the GPU (`render.ts`), painted in floats. An overlay. */
export const gpuPictureFrame: GpuRenderer<typeof pictureFrame.props> = (
  input,
  props,
  { device },
) => {
  const { marks } = frameVector.draw(props, input);
  const place = placeTransform(props.placement, input);
  return drawnPicture(device, input.width, input.height, (sink, cover) =>
    drawMarks(sink, cover, marks, place),
  );
};
