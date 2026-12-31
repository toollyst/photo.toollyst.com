import { drawnPicture } from '../../render/gpu/paint/drawing';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { drawMarks, placeTransform } from '../paint-ops';
import type { livePaint } from './spec';
import { livePaintVector } from './vector';

/*
 * Worker only. Live Paint on the GPU (`render.ts`): the faces and edges
 * its vectors draw, in its box, each coverage rasterised as the canvas
 * draws it and its paint laid on in floats (`paint-ops.ts`). An overlay.
 */
export const gpuLivePaint: GpuRenderer<typeof livePaint.props> = (
  input,
  props,
  { device },
) => {
  const { marks } = livePaintVector.draw(props, input);
  const place = placeTransform(props.placement, input);
  return drawnPicture(device, input.width, input.height, (sink, cover) =>
    drawMarks(sink, cover, marks, place),
  );
};
