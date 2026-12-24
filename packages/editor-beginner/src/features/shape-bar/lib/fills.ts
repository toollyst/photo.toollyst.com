import { msg } from '@photo/editor';

/**
 * The fills to pick from: the design's colors, set on the shape as data
 * (its own colors, not the app's), and one gradient.
 */
export const FILLS = [
  { name: msg('Lavender'), values: { fillStyle: 'solid', fill: '#cfc7ff' } },
  { name: msg('Clay'), values: { fillStyle: 'solid', fill: '#e8b49a' } },
  { name: msg('Mint'), values: { fillStyle: 'solid', fill: '#6fd6b2' } },
  { name: msg('Cream'), values: { fillStyle: 'solid', fill: '#fff7ee' } },
  {
    name: msg('Sunset'),
    values: {
      fillStyle: 'gradient',
      fill: '#f2a27e',
      fillEnd: '#9c8cff',
      fillAngle: 135,
    },
  },
] as const;

/** What a fill looks like on its swatch: the same colors, as CSS. */
export const paintOf = (values: (typeof FILLS)[number]['values']) =>
  values.fillStyle === 'gradient'
    ? `linear-gradient(135deg, ${values.fill}, ${values.fillEnd})`
    : values.fill;

export const OUTLINE = { strokeWidth: 1, stroke: '#ffffff' };

/** The fill a shape has now, when it is one of them. */
export const fillIn = (values: Record<string, unknown>) =>
  FILLS.find((fill) =>
    Object.entries(fill.values).every(
      ([key, value]) =>
        String(values[key]).toLowerCase() === String(value).toLowerCase(),
    ),
  );
