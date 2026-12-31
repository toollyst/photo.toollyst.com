import { type FormValues, normalizeArea } from '@photo/engine';

import { USUAL_MARGIN, widened, widenedOf } from './area-margin';
import { type HoleMask, holeMaskOf, holeValues } from './holes';
import { brushMargin, strokeMargin, withStrokeMargin } from './stroke-margin';

/*
 * The margin a fill's holes have, read from its mask and changed for all of
 * them: what was selected grown by it (`area-margin.ts`), each stroke by
 * its own (`stroke-margin.ts`). What was taken back stays as it was.
 */

/** A margin in % of the picture's shorter side, or as wide as each stroke's brush has it. */
export type FillMargin = number | 'brush';

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

/** What was selected in a mask, and its margin: null when something else is there before the strokes. */
export function selectedIn({ base }: HoleMask) {
  const [part, ...more] = base;
  if (more.length || part?.op !== 'add' || part.off) return null;
  const { shape } = part;
  const own = widenedOf(
    shape.kind === 'area'
      ? shape.area
      : { parts: [part], feather: 0, invert: false },
  );
  return own && (own.margin > 0 || shape.kind !== 'area')
    ? own
    : { shape, margin: 0 };
}

/**
 * The margin a fill's holes have: `brush` when each stroke has its brush's,
 * or they aren't all the same. Null for a mask that has none to change: a
 * box or an older brush mask.
 */
export function marginOf(values: FormValues): FillMargin | null {
  // One that was only selected is an area made by `widened`, whole.
  const area = values.mask === 'area' && normalizeArea(values.maskSelection);
  if (!area) return null;
  const alone = widenedOf(area);
  if (alone) return alone.margin;
  const mask = holeMaskOf({ ...values, maskSelection: area });
  if (!mask) return null;
  const { base } = mask;
  const strokes = mask.strokes.filter(({ erase }) => !erase).map(strokeMargin);
  const selected = base.length ? selectedIn(mask) : null;
  if (base.length && !(selected && selected.margin > 0)) return null;
  if (!strokes.length) return selected?.margin ?? null;
  const margins = [
    ...(selected ? [selected.margin] : []),
    ...strokes.map(({ margin }) => margin),
  ];
  const [first] = margins;
  const brushes = strokes.every(({ size, margin }) =>
    near(margin, brushMargin(size)),
  );
  return !brushes && margins.every((margin) => near(margin, first))
    ? first
    : 'brush';
}

/** A fill's mask with another margin round all its holes; null for one that has none to change. */
export function withMargin(
  values: FormValues,
  margin: FillMargin,
): FormValues | null {
  const area = values.mask === 'area' && normalizeArea(values.maskSelection);
  if (!area || marginOf(values) === null) return null;
  const chosen = margin === 'brush' ? USUAL_MARGIN : margin;
  const alone = widenedOf(area);
  if (alone) return { maskSelection: widened(alone.shape, chosen) };
  const mask = holeMaskOf({ ...values, maskSelection: area });
  if (!mask) return null;
  const selected = mask.base.length ? selectedIn(mask) : null;
  return holeValues({
    ...mask,
    base: selected
      ? [
          {
            op: 'add',
            shape: { kind: 'area', area: widened(selected.shape, chosen) },
          },
        ]
      : [],
    strokes: mask.strokes.map((stroke) => {
      if (stroke.erase) return stroke;
      const { size } = strokeMargin(stroke);
      return withStrokeMargin(
        { ...stroke, size },
        margin === 'brush' ? brushMargin(size) : margin,
      );
    }),
  });
}
