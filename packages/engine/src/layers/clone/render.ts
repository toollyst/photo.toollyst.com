import { retouching } from '../../render/strokes/retouch';
import type { LayerRenderer } from '../define';
import { clone } from './spec';

export const renderClone: LayerRenderer<typeof clone.props> = async (
  input,
  props,
  context,
) => {
  const { retouch, strokes, keep } = retouching(
    'clone',
    clone.props,
    props,
    input,
    context,
  );
  const plane = { top: props.planeTop, bottom: props.planeBottom };
  for (const stroke of strokes) {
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
  await keep();
  return retouch.out;
};
