import type { Stroke } from '../../core/types';
import { type Retouch, retouching } from '../../render/strokes/retouch';
import type { PlaneEdges } from '../../retouch/plane';
import type { LayerRenderer } from '../define';
import { clone } from './spec';

/** One stroke copied. */
export async function cloneStroke(
  retouch: Retouch,
  stroke: Stroke,
  plane: PlaneEdges,
) {
  const box = retouch.boxOf(stroke);
  if (!box) return;
  const coverage = retouch.coverage(stroke, box);
  if (stroke.erase) {
    retouch.erase(box, coverage);
    return;
  }
  const copied = await retouch.copied(stroke, box, plane);
  if (copied) retouch.paint(box, copied, coverage);
}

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
  for (const stroke of strokes) await cloneStroke(retouch, stroke, plane);
  await keep();
  return retouch.out;
};
