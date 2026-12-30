import type { Photo } from '@photo/editor';
import {
  DEFAULT_PPI,
  fromPixels,
  parseLength,
  type Size,
  toPixels,
  type Unit,
} from '@photo/engine';

/*
 * Lengths and places of a photo as its document measures them: numbers in
 * its unit, places counted from where its rulers do. A number may be typed
 * in any unit there is ("20mm", "2in", "50%").
 */

/** How many places after the point say one no finer than can be seen. */
const PLACES: Record<Unit, number> = {
  px: 1,
  in: 3,
  cm: 2,
  mm: 2,
  pt: 1,
  pc: 2,
  '%': 2,
};

export type Lengths = {
  unit: Unit;
  /** What an arrow key adds. */
  step: number;
  /** Pixels as they are said. */
  show: (px: number) => number;
  /** A number in the unit, in pixels. */
  pixels: (value: number) => number;
  /** What was typed with a unit of its own, as a number in this one; null when there is none. */
  read: (text: string) => number | null;
};

/**
 * How a length along a side of `photo` is said, or, with `place`, how far a
 * place on that side is from the rulers' zero.
 */
export function lengthsOf(
  { layout }: Pick<Photo, 'layout'>,
  frame: Size,
  axis: 'x' | 'y',
  { place = false }: { place?: boolean } = {},
): Lengths {
  const unit = layout?.units ?? 'px';
  const ppi = layout?.ppi ?? DEFAULT_PPI;
  const side = axis === 'x' ? frame.width : frame.height;
  const zero = place ? (layout?.zero?.[axis] ?? 0) : 0;
  const said = (px: number) => fromPixels(px, unit, ppi, side) ?? px;
  return {
    unit,
    step: unit === 'in' || unit === 'cm' ? 0.1 : 1,
    show: (px) => {
      const by = 10 ** PLACES[unit];
      return Math.round(said(px - zero) * by) / by + 0;
    },
    pixels: (value) => (toPixels(value, unit, ppi, side) ?? value) + zero,
    read: (text) => {
      if (!/[a-z%]\s*$/i.test(text)) return null;
      const px = parseLength(text.toLowerCase().replace(',', '.'), ppi, side);
      return px === null ? null : said(px);
    },
  };
}

/** The unit after a number, close to it only where it is one mark. */
export const withUnit = (value: number, unit: Unit) =>
  unit === '%' ? `${value}%` : `${value} ${unit}`;
