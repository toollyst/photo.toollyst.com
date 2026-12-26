import { alphaOf, moved, retouching } from '../../render/retouch';
import { healPatch } from '../../retouch/membrane';
import { clipBox } from '../../retouch/pixels';
import { spotOffset } from '../../retouch/spot';
import { brushPixels } from '../../retouch/strokes';
import type { LayerRenderer } from '../define';
import { EDGE, FAINT, SEARCH } from './reach';
import { heal } from './spec';

export const renderHeal: LayerRenderer<typeof heal.props> = async (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  const { retouch, strokes, keep } = retouching(
    'heal',
    heal.props,
    props,
    input,
    context,
  );
  const plane = { top: props.planeTop, bottom: props.planeBottom };
  for (const stroke of strokes) {
    const box = retouch.boxOf(stroke, EDGE);
    if (!box) continue;
    const coverage = retouch.coverage(stroke, box);
    if (stroke.erase) {
      retouch.erase(box, coverage);
      continue;
    }
    // The faintest edge of a soft brush shows nothing: it counts as the
    // ring whose color the healing meets.
    const hole = alphaOf(coverage, FAINT);
    let source = await retouch.copied(stroke, box, plane);
    // Found by itself, and gone since: found again in what shows. One put
    // there by hand is left out where it is gone.
    if (
      source &&
      stroke.found &&
      retouch.sourceGone(stroke, box, source, hole)
    ) {
      source = null;
    }
    if (!source) {
      // Spot healing: look around the stroke for a source.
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
      if (!area) continue;
      const around = new Uint8Array(area.width * area.height);
      for (let y = 0; y < box.height; y++) {
        const row = (y + box.y - area.y) * area.width + (box.x - area.x);
        around.set(hole.subarray(y * box.width, (y + 1) * box.width), row);
      }
      const shift = spotOffset(retouch.read(area), around, brush);
      if (!shift) continue;
      source = retouch.read(moved(box, shift));
    }
    const healed = healPatch(retouch.read(box), source, hole);
    retouch.paint(box, healed, coverage);
  }
  await keep();
  return retouch.out;
};
