/*
 * Selective Color, as Photoshop has it: for each of nine colors (reds,
 * yellows, greens, cyans, blues, magentas, whites, neutrals, blacks) more
 * or less cyan, magenta, yellow and black, in the pixels that hold that
 * color. Relative changes a channel by how much ink it already has;
 * absolute by the full amount. Pure, on RGBA bytes in place.
 */

/** −100–100 of each ink. */
export type InkShift = {
  cyan: number;
  magenta: number;
  yellow: number;
  black: number;
};

export const SELECTIVE_COLORS = [
  'reds',
  'yellows',
  'greens',
  'cyans',
  'blues',
  'magentas',
  'whites',
  'neutrals',
  'blacks',
] as const;

export type SelectiveColor = (typeof SELECTIVE_COLORS)[number];

export type SelectiveColorSettings = {
  colors: Partial<Record<SelectiveColor, InkShift>>;
  relative: boolean;
};

/** How much of each color a pixel (0–1 channels) holds, 0–1. */
export function selectiveWeights(
  r: number,
  g: number,
  b: number,
): Record<SelectiveColor, number> {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const mid = r + g + b - max - min;
  return {
    reds: max === r && r > g && r > b ? max - mid : 0,
    yellows: min === b && b < r && b < g ? mid - min : 0,
    greens: max === g && g > r && g > b ? max - mid : 0,
    cyans: min === r && r < g && r < b ? mid - min : 0,
    blues: max === b && b > r && b > g ? max - mid : 0,
    magentas: min === g && g < r && g < b ? mid - min : 0,
    whites: min > 0.5 ? (min - 0.5) * 2 : 0,
    blacks: max < 0.5 ? (0.5 - max) * 2 : 0,
    neutrals: Math.max(0, 1 - (Math.abs(max - 0.5) + Math.abs(min - 0.5))),
  };
}

const INKS = ['cyan', 'magenta', 'yellow'] as const;

/** Whether nothing moves. */
export const isNeutralSelective = (settings: SelectiveColorSettings) =>
  Object.values(settings.colors).every(
    (shift) =>
      !shift ||
      (!shift.cyan && !shift.magenta && !shift.yellow && !shift.black),
  );

export function selectiveColor(
  data: Uint8ClampedArray,
  settings: SelectiveColorSettings,
): void {
  if (isNeutralSelective(settings)) return;
  const shifts = SELECTIVE_COLORS.flatMap((color) => {
    const shift = settings.colors[color];
    return shift ? [{ color, shift }] : [];
  });
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
    const weights = selectiveWeights(rgb[0], rgb[1], rgb[2]);
    const out = [...rgb];
    for (const { color, shift } of shifts) {
      const amount = weights[color];
      if (!amount) continue;
      const k = shift.black / 100;
      for (let c = 0; c < 3; c++) {
        // Ink is 1 − value: more cyan takes red away.
        const ink = shift[INKS[c]] / 100;
        const scale = settings.relative ? 1 - rgb[c] : 1;
        const change = Math.max(
          -rgb[c],
          Math.min(1 - rgb[c], ((-1 - ink) * k - ink) * scale),
        );
        out[c] += change * amount;
      }
    }
    data[i] = out[0] * 255;
    data[i + 1] = out[1] * 255;
    data[i + 2] = out[2] * 255;
  }
}
