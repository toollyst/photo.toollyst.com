import { Retouch, samplePicture } from '../../render/retouch';
import type { LayerRenderer } from '../define';
import type { clone } from './spec';

export const renderClone: LayerRenderer<typeof clone.props> = (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  const retouch = new Retouch(
    samplePicture(input, props.sample, context),
    width,
    height,
  );
  const plane = { top: props.planeTop, bottom: props.planeBottom };
  for (const stroke of props.strokes) {
    const box = retouch.boxOf(stroke);
    if (!box) continue;
    const coverage = retouch.coverage(stroke, box);
    if (stroke.erase) {
      retouch.erase(box, coverage);
      continue;
    }
    const copied = retouch.copied(stroke, box, plane);
    if (copied) retouch.paint(box, copied, coverage);
  }
  return retouch.out;
};
