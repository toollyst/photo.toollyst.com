import { hexOfRgb, hsbOf, labOf, type MeanColor } from '@photo/engine';

/*
 * A color said in numbers, one way for wherever one is: under the mouse,
 * a sample pinned. Pure.
 */

export const NOTATIONS = ['rgb', 'hsb', 'lab', 'hex'] as const;
export type Notation = (typeof NOTATIONS)[number];

/** What each is called, everywhere the same. */
export const NOTATION_NAMES: Readonly<Record<Notation, string>> = {
  rgb: 'RGB',
  hsb: 'HSB',
  lab: 'Lab',
  hex: 'Hex',
};

const whole = (values: readonly number[]) =>
  // Never −0.
  values.map((value) => Math.round(value) || 0);

export const hexSaid = ({ rgb }: Pick<MeanColor, 'rgb'>) => hexOfRgb(rgb);

/** Its three numbers with a letter before each, or its hex. */
export function saidIn(
  notation: Notation,
  { rgb }: Pick<MeanColor, 'rgb'>,
): readonly (readonly [letter: string, value: string])[] {
  const [r, g, b] = rgb;
  if (notation === 'hex') return [['', hexSaid({ rgb })]];
  const values = whole(
    notation === 'rgb'
      ? rgb
      : notation === 'hsb'
        ? hsbOf(r, g, b)
        : labOf(r, g, b),
  );
  return [...NOTATION_NAMES[notation].toUpperCase()].map((letter, i) => [
    notation === 'lab' && i ? letter.toLowerCase() : letter,
    String(values[i]),
  ]);
}
