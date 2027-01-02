import type { ColorStop } from '../core/paint/paint-geometry';

/*
 * What is filled with a paint seen through in part, filled solid instead:
 * a layer's stroke goes round the shape, not round what shows of its
 * gradient, as in Photoshop (`render/pipeline.ts`).
 */

type Values = Record<string, unknown>;

/** Whether a color (`#rrggbb`, `#rrggbbaa`, `transparent`) is seen through. */
const clear = (color: unknown) =>
  color === 'transparent' ||
  (typeof color === 'string' &&
    color.length === 9 &&
    color.slice(7).toLowerCase() !== 'ff');

const anyClear = (colors: unknown) =>
  Array.isArray(colors) &&
  colors.some((each: Partial<ColorStop> | null) => clear(each?.color));

const SOLID = '#000000';

/** A shape's or path's values filled solid; null when its fill is, or it has none. */
export function solidFilled(values: Values): Values | null {
  const { fill, fillStyle } = values;
  const through =
    fillStyle === 'solid' || fillStyle === undefined
      ? clear(fill) && fill !== 'transparent'
      : fillStyle === 'pattern'
        ? values.fillPattern === 'art' ||
          values.fillPattern === 'image' ||
          clear(values.fillPatternBackground ?? 'transparent')
        : fillStyle === 'freeform' && anyClear(values.fillPoints)
          ? true
          : values.fillGradientType === 'noise'
            ? values.fillGradientTransparency === true
            : clear(fill) ||
              clear(values.fillEnd) ||
              anyClear(values.fillStops);
  return through ? { ...values, fillStyle: 'solid', fill: SOLID } : null;
}

/** A gradient layer's values in one solid color; null when nothing shows through it. */
export function solidGradientLayer(values: Values): Values | null {
  const through =
    values.gradientType === 'noise'
      ? values.transparency === true
      : clear(values.from) ||
        clear(values.to ?? 'transparent') ||
        anyClear(values.stops);
  return through
    ? { ...values, gradientType: 'solid', from: SOLID, to: SOLID, stops: [] }
    : null;
}
