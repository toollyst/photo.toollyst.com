import { drawnPicture } from '../../render/gpu/paint/drawing';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { drawMarks, placeTransform } from '../paint-ops';
import type { tree } from './spec';
import { treeVector } from './vector';

/* Worker only. Its outlines on the GPU (`render.ts`), painted in floats. An overlay. */
export const gpuTree: GpuRenderer<typeof tree.props> = (
  input,
  props,
  { device },
) => {
  const { marks } = treeVector.draw(props, input);
  const place = placeTransform(props.placement, input);
  return drawnPicture(device, input.width, input.height, (sink, cover) =>
    drawMarks(sink, cover, marks, place),
  );
};
