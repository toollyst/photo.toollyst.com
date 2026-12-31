import { bandShares, colorIn, grayShares, hsbOf } from '@photo/engine';

import type { Rgb } from '../../../shared/lib/mean-color';
import type { Pull } from '../../../shared/model/stage/color-view';

/*
 * Dragging a color of the photo: which of a layer's values that color is
 * made from, by the engine's own weights, and where a drag takes them. A
 * color between two moves both, so that what is under the pointer moves by
 * as much as was dragged: by their shares alone, one halfway would move by
 * half of it. Pure.
 */

/** One value a color takes part of. */
export type Pulled = {
  key: string;
  /** How much of the color it is, 0–1: together 1. */
  share: number;
  /** Its value as the drag begins. */
  from: number;
  least: number;
  most: number;
};

/** A share under this moves nothing by a whole step, as far as any value goes. */
const NONE = 0.0025;

/** Whether a color is one the mixer, or black & white, has anything of to move. */
export const hasColor = ([r, g, b]: Rgb) => colorIn(r, g, b) > 0;

const pulledOf = (
  shares: readonly { id: string; share: number }[],
  keyOf: (id: string) => string,
  values: Readonly<Record<string, unknown>>,
  ends: { least: number; most: number },
): Pulled[] =>
  shares
    .filter(({ share }) => share > NONE)
    .map(({ id, share }) => {
      const key = keyOf(id);
      return { key, share, from: Number(values[key]), ...ends };
    })
    .sort((a, b) => b.share - a.share);

/** The mixer's values of a color, the one it is most of first. */
export const pulledInMixer = (
  [r, g, b]: Rgb,
  pull: Pull,
  values: Readonly<Record<string, unknown>>,
): Pulled[] =>
  pulledOf(bandShares(hsbOf(r, g, b)[0]), (id) => `${id}${pull}`, values, {
    least: -100,
    most: 100,
  });

/** Black & white's of the same. */
export const pulledInGray = (
  [r, g, b]: Rgb,
  values: Readonly<Record<string, unknown>>,
): Pulled[] =>
  pulledOf(grayShares(r, g, b), (id) => id, values, { least: -200, most: 300 });

/** Where a drag of `by` steps takes them, each to its own end and no further. */
export function pulledTo(
  pulled: readonly Pulled[],
  by: number,
): Record<string, number> {
  const even = pulled.reduce((sum, { share }) => sum + share * share, 0);
  return Object.fromEntries(
    pulled.map(({ key, share, from, least, most }) => [
      key,
      Math.min(most, Math.max(least, Math.round(from + (by * share) / even))),
    ]),
  );
}
