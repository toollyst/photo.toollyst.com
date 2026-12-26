import type { Stroke } from '@photo/engine';

import { USUAL_MARGIN } from './area-margin';

/*
 * The margin of what is painted to be filled. A hand's stroke is over the
 * thing already, so its margin goes by its brush: half as far out as the
 * brush is wide, and no more than what is selected takes. Each stroke keeps
 * it as its own width and softness: wider by it, and soft there alone, so
 * all that was painted is filled whole and nothing past the margin changes.
 * What the stroke was is told back from the two.
 */

/** A margin reaches at least this far, in % of the shorter side: a sharp thin line's own color goes that far past it (docs/build/items/S-30.md). */
export const LEAST_MARGIN = 0.15;

/** How much wider a stroke is kept, and its softness (its blur's sigma), of its margin: together they reach the margin and no farther. */
const WIDER = 1.15;
const SIGMA = 0.2;
/** A stroke's blur, of its width at softness 100 (`paintStrokes`). */
const BLUR = 0.25;

/** The margin of a stroke `size` wide, both in % of the picture's shorter side. */
export const brushMargin = (size: number): number =>
  Math.min(USUAL_MARGIN, Math.max(LEAST_MARGIN, size / 2));

/** A stroke as what is filled keeps it, `margin` wider on every side. */
export function withStrokeMargin(
  stroke: Pick<Stroke, 'size' | 'points' | 'pressure'>,
  margin: number,
): Stroke {
  const size = stroke.size + WIDER * Math.max(0, margin);
  return {
    erase: false,
    size,
    points: stroke.points,
    ...(stroke.pressure ? { pressure: stroke.pressure } : {}),
    ...(margin > 0 ? { soft: (100 * SIGMA * margin) / (BLUR * size) } : {}),
  };
}

/** The width a stroke was painted with, and its margin. */
export function strokeMargin({
  size,
  soft = 0,
}: Pick<Stroke, 'size' | 'soft'>) {
  const margin = (BLUR * size * soft) / 100 / SIGMA;
  return { size: Math.max(0, size - WIDER * margin), margin };
}
