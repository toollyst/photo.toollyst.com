import { type Area, normalizeArea } from '../../core/area/area';
import { hashString, stableStringify } from '../../core/hash';
import type { Rect } from '../../core/types';

/*
 * What a patch moves, once a crop cut its place off: a mask is drawn on the
 * picture there is, so all of the area is kept drawn on a sheet of its own
 * besides (`whole`), with where that sheet lies now. It holds for the mask
 * it was made of (`wholeOf`): changed since, that is what is moved. Pure.
 */

/** The area as the sheet has it, and the sheet's box on the picture (0–1 of it). */
export type Sheet = { area: Area; box: Rect };

/** Which mask that is, as a layer reads it. */
const saidOf = ({ maskSelection }: Readonly<Record<string, unknown>>): string =>
  hashString(stableStringify(normalizeArea(maskSelection)));

/** The values that keep all of an area `mask` holds, on a sheet. */
export const wholeValues = (
  mask: Readonly<Record<string, unknown>>,
  { area, box }: Sheet,
): { whole: Area; wholeOf: string } => ({
  whole: {
    parts: [
      {
        op: 'add',
        shape: {
          kind: 'moved',
          area,
          matrix: [box.width, 0, 0, box.height, box.x, box.y],
        },
      },
    ],
    feather: 0,
    invert: false,
  },
  wholeOf: saidOf(mask),
});

/** What a layer keeps of all it moves, when that is of the mask it has now. */
export function sheetOf(
  props: Readonly<Record<string, unknown>>,
): Sheet | null {
  if (
    props.mask !== 'area' ||
    props.maskInvert ||
    (props.maskDensity ?? 100) !== 100 ||
    !props.wholeOf ||
    props.wholeOf !== saidOf(props)
  ) {
    return null;
  }
  const shape = (props.whole as Area | null)?.parts[0]?.shape;
  if (shape?.kind !== 'moved') return null;
  const [width, , , height, x, y] = shape.matrix;
  return { area: shape.area, box: { x, y, width, height } };
}
