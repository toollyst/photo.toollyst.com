import { moved, Retouch, samplePicture } from '../../render/retouch';
import { strokeShift } from '../../retouch/strokes';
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
  for (const stroke of props.strokes) {
    const box = retouch.boxOf(stroke);
    if (!box) continue;
    const coverage = retouch.coverage(stroke, box);
    if (stroke.erase) {
      retouch.erase(box, coverage);
      continue;
    }
    const shift = strokeShift(stroke, width, height);
    if (shift) retouch.paint(box, retouch.read(moved(box, shift)), coverage);
  }
  return retouch.out;
};
