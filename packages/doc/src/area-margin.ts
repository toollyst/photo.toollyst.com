import {
  type Area,
  type AreaEdge,
  type AreaShape,
  type FormValues,
  normalizeArea,
} from '@photo/engine';

/*
 * The margin a selection is filled over with: a thing selected to its very
 * edge leaves a rim of its color where it was. What is selected is grown by
 * the same distance on every side, and only the grown band is soft: all
 * that was selected is filled whole, what is only half selected too (it
 * would show through as a ghost), and past the margin nothing changes. It
 * is kept as values of the fill's own mask, so it can be changed after, and
 * the selection stays as it is.
 *
 * One distance everywhere, whatever the picture holds there: never told by
 * other things or people found in it, nor by what is in front (US
 * 12,536,625 and 12,406,342).
 */

/** The margin erasing takes, in % of the picture's shorter side: what leaves nothing of a thing round where it was (docs/build/items/S-23.md). */
export const USUAL_MARGIN = 1.2;

/** How far of the margin the edge moves out, and its feather: together they reach the margin and no farther. */
const OUT = 0.6;
const SOFT = 0.37;

/** `shape` as the mask of a fill, `margin` (% of the picture's shorter side) wider; at 0, as it is. */
export function widened(shape: AreaShape, margin: number): Area {
  const area: Area = {
    parts: [{ op: 'add', shape }],
    feather: 0,
    invert: false,
  };
  if (!(margin > 0)) return area;
  const edge: AreaEdge = {
    kind: 'edge',
    specks: 0,
    even: 0,
    radius: 0,
    contrast: 0,
    move: margin * OUT,
    soft: true,
    whole: true,
  };
  return { ...area, feather: margin * SOFT, modify: [edge] };
}

/** What a fill made over a selection was made of, and its margin; null for any other mask. */
function partsOf(
  values: FormValues,
): { shape: AreaShape; margin: number } | null {
  const area = values.mask === 'area' && normalizeArea(values.maskSelection);
  if (!area || area.invert || area.parts.length !== 1) return null;
  const [{ op, shape }] = area.parts;
  // It wraps what was selected, whole, or pixels drawn of it.
  if (op !== 'add' || (shape.kind !== 'area' && shape.kind !== 'pixels')) {
    return null;
  }
  const [edge, ...more] = area.modify ?? [];
  if (!edge) return area.feather ? null : { shape, margin: 0 };
  return more.length || edge.kind !== 'edge' || !(edge.move > 0)
    ? null
    : { shape, margin: edge.move / OUT };
}

/** The margin (% of the shorter side) a fill's mask has; null for one that isn't made of a selection. */
export const marginOf = (values: FormValues): number | null =>
  partsOf(values)?.margin ?? null;

/** A fill's mask with another margin; null for one that has none to change. */
export function withMargin(
  values: FormValues,
  margin: number,
): FormValues | null {
  const made = partsOf(values);
  return made && { maskSelection: widened(made.shape, margin) };
}
