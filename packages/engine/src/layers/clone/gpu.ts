import { gpuRetouching } from '../../render/gpu/paint/retouch';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { clone } from './spec';

/*
 * Worker only. The clone stamp on the GPU (`render.ts`): stroke by stroke,
 * what shows at each stroke's source (shifted, along a plane or through
 * the Clone Source transform) painted through its brush, in floats.
 */
export const gpuClone: GpuRenderer<typeof clone.props> = (
  input,
  props,
  { device, under },
) => {
  const { retouch, strokes, keep } = gpuRetouching(
    'clone',
    clone.props,
    props,
    device,
    input,
    under,
  );
  const plane = { top: props.planeTop, bottom: props.planeBottom };
  for (const stroke of strokes) {
    const box = retouch.boxOf(stroke);
    if (!box) continue;
    const brush = retouch.coverage(stroke, box);
    if (stroke.erase) retouch.erase(box, brush.picture);
    else {
      const copied = retouch.copied(stroke, box, plane);
      if (copied) {
        retouch.paint(box, copied, brush.picture);
        closePicture(device, copied);
      }
    }
    closePicture(device, brush.picture);
  }
  keep();
  return retouch.painted;
};
