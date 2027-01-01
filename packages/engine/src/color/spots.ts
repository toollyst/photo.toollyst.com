/*
 * Inks of their own (spot colors) in what is drawn: which colors stand for
 * one, and how much of it a pixel is. Pure.
 */

/** One ink, by the name the press knows it by. */
export type SpotInk = {
  name: string;
  /** The four inks (0–1) that stand for it where it isn't there. */
  cmyk: readonly [number, number, number, number];
  /** How it looks whole on paper, `#rrggbb`. */
  solid: string;
};

/** What a color of the picture stands for: which ink, how much of it (0–1), and whether what is under it stays (overprint). */
export type SpotMark = { ink: number; tint: number; over?: true };

export type SpotInks = {
  inks: readonly SpotInk[];
  /** By the color (`#rrggbb`) that stands for it where it is drawn. */
  marks: Readonly<Record<string, SpotMark>>;
  /** The steps that are nothing but inks laid over what is under them. */
  over?: readonly string[];
};

/**
 * How much of an ink each pixel has (0–255): what is darker in `gray`, the
 * picture with the ink as the gray of its tint, than in `white`, the same
 * with it white (RGBA both). Whatever is over it, fades it or cuts it is in
 * both, so only the ink is left.
 */
export function inkAmounts(
  white: Uint8ClampedArray,
  gray: Uint8ClampedArray,
): Uint8Array {
  const amounts = new Uint8Array(white.length >> 2);
  for (let p = 0; p < amounts.length; p++) {
    const i = p * 4;
    const apart =
      (white[i] + white[i + 1] + white[i + 2]) * white[i + 3] -
      (gray[i] + gray[i + 1] + gray[i + 2]) * gray[i + 3];
    amounts[p] = Math.min(255, Math.max(0, apart / 765 + 0.5));
  }
  return amounts;
}

const grayOf = (tint: number) => {
  const level = Math.round(255 * (1 - tint))
    .toString(16)
    .padStart(2, '0');
  return `#${level}${level}${level}`;
};

/** What each marked color is drawn as: white, or the gray of its tint for one ink. */
export function inkColors(
  { marks }: SpotInks,
  ink: number | null,
): Map<string, string> {
  return new Map(
    Object.entries(marks).map(([color, mark]) => [
      color,
      mark.ink === ink ? grayOf(mark.tint) : '#ffffff',
    ]),
  );
}
