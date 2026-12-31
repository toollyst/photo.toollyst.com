import {
  fillHandles,
  fillHandleValues,
  type GradientHandles,
  layerHandles,
  layerHandleValues,
} from '@photo/engine';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { type Graded, setGraded } from './on-photo';

/*
 * The line of a gradient on the photo. A linear fill keeps only its
 * direction and where along it its ends are, so where across the shape a
 * hand has the line is remembered here, and holds while the values are
 * those it was left with.
 */

let across: { stepId: string; values: string; by: XY } | null = null;

const LINE = ['fillAngle', 'fillFrom', 'fillTo'];
const lineValues = ({ values }: Pick<Graded, 'values'>) =>
  JSON.stringify(LINE.map((key) => values[key] ?? null));

/** The handles, in pixels from the middle of the layer's box; null when its fill has none. */
export function lineOf(graded: Graded): GradientHandles | null {
  if (graded.kind === 'mesh') return null;
  if (graded.kind === 'layer') return layerHandles(graded.values, graded.box);
  const line = fillHandles(graded.values, graded.box);
  if (
    line?.kind !== 'linear' ||
    across?.stepId !== graded.stepId ||
    across.values !== lineValues(graded)
  ) {
    return line;
  }
  const { by } = across;
  return {
    ...line,
    from: { x: line.from.x + by.x, y: line.from.y + by.y },
    to: { x: line.to.x + by.x, y: line.to.y + by.y },
  };
}

/** Puts the line there, `more` values with it. */
export function putLine(
  photoId: string,
  graded: Graded,
  line: GradientHandles,
  more: Record<string, unknown> = {},
) {
  const made =
    graded.kind === 'layer'
      ? layerHandleValues(graded.values, line, graded.box)
      : fillHandleValues(line, graded.box);
  if (graded.kind === 'fill' && line.kind === 'linear') {
    const values = { ...graded.values, ...made, fillStyle: 'gradient' };
    const kept = fillHandles(values, graded.box);
    if (kept) {
      across = {
        stepId: graded.stepId,
        values: lineValues({ values }),
        by: { x: line.from.x - kept.from.x, y: line.from.y - kept.from.y },
      };
    }
  }
  setGraded(photoId, graded, { ...made, ...more });
}
