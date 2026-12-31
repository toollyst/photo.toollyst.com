import type { Stroke } from '../../core/types';
import {
  alphaOf,
  moved,
  type Retouch,
  retouching,
} from '../../render/strokes/retouch';
import { healPatch } from '../../retouch/membrane';
import { clipBox, type PixelBox } from '../../retouch/pixels';
import type { PlaneEdges } from '../../retouch/plane';
import { spotOffset } from '../../retouch/spot';
import { brushPixels } from '../../retouch/strokes';
import type { LayerRenderer } from '../define';
import { EDGE, FAINT, SEARCH } from './reach';
import { heal } from './spec';

/**
 * Where a healing stroke that says no source finds one: the shift from it
 * to the place round it that fits best, those `without` left out; null when
 * none does. `box` is the stroke's, `hole` what of that it covers.
 */
export function sourceFor(
  retouch: Pick<Retouch, 'read' | 'width' | 'height'>,
  stroke: Stroke,
  box: PixelBox,
  hole: Uint8Array,
  without?: readonly { dx: number; dy: number }[],
): { dx: number; dy: number } | null {
  const { width, height } = retouch;
  const brush = Math.max(1, brushPixels(stroke, width, height));
  const room = Math.ceil(brush * SEARCH);
  const area = clipBox(
    {
      x: box.x - room,
      y: box.y - room,
      width: box.width + 2 * room,
      height: box.height + 2 * room,
    },
    width,
    height,
  );
  if (!area) return null;
  const around = new Uint8Array(area.width * area.height);
  for (let y = 0; y < box.height; y++) {
    const row = (y + box.y - area.y) * area.width + (box.x - area.x);
    around.set(hole.subarray(y * box.width, (y + 1) * box.width), row);
  }
  return spotOffset(retouch.read(area), around, brush, without);
}

/** What of its box a healing stroke covers. The faintest edge of a soft brush shows nothing: it counts as the ring whose color the healing meets. */
export const healedHole = (coverage: OffscreenCanvas) =>
  alphaOf(coverage, FAINT);

/** One stroke healed. */
export async function healStroke(
  retouch: Retouch,
  stroke: Stroke,
  plane: PlaneEdges,
) {
  const box = retouch.boxOf(stroke, EDGE);
  if (!box) return;
  const coverage = retouch.coverage(stroke, box);
  if (stroke.erase) {
    retouch.erase(box, coverage);
    return;
  }
  const hole = healedHole(coverage);
  let source = await retouch.copied(stroke, box, plane);
  // Found by itself, and gone since: found again in what shows. One put
  // there by hand is left out where it is gone.
  if (source && stroke.found && retouch.sourceGone(stroke, box, source, hole)) {
    source = null;
  }
  if (!source) {
    const shift = sourceFor(retouch, stroke, box, hole);
    if (!shift) return;
    source = retouch.read(moved(box, shift));
  }
  retouch.paint(box, healPatch(retouch.read(box), source, hole), coverage);
}

export const renderHeal: LayerRenderer<typeof heal.props> = async (
  input,
  props,
  context,
) => {
  const { retouch, strokes, keep } = retouching(
    'heal',
    heal.props,
    props,
    input,
    context,
  );
  const plane = { top: props.planeTop, bottom: props.planeBottom };
  for (const stroke of strokes) await healStroke(retouch, stroke, plane);
  await keep();
  return retouch.out;
};
