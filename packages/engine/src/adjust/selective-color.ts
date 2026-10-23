/*
 * Selective Color, as Photoshop has it: for each of nine colors (reds,
 * yellows, greens, cyans, blues, magentas, whites, neutrals, blacks) more
 * or less cyan, magenta, yellow and black, in the pixels that hold that
 * color. Relative changes a channel by how much ink it already has;
 * absolute by the full amount. Pure: one color in floats
 * (`selectiveColorOf`, what the GPU works out), or RGBA bytes in place.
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

/** The colors that have a shift, each with it. */
export type SelectiveShifts = readonly {
  color: SelectiveColor;
  shift: InkShift;
}[];

export const selectiveShifts = (
  settings: SelectiveColorSettings,
): SelectiveShifts =>
  SELECTIVE_COLORS.flatMap((color) => {
    const shift = settings.colors[color];
    return shift ? [{ color, shift }] : [];
  });

/**
 * One color (0–1 channels, any number) with the shifts, in floats. A
 * change never takes a channel past black or white, as Photoshop's stops
 * it there; light already past them stays. Past 0–1 (RT-132): the
 * colors' weights, which add up to 1 within 0–1, are shared out so they
 * still do (whites past white would weigh more than 1); relative ink is
 * what a channel lacks of white, none past it; absolute ink takes the
 * same share of light past white as of white, so the light stays past it.
 */
export function selectiveColorOf(
  rgb: readonly number[],
  shifts: SelectiveShifts,
  relative: boolean,
): [number, number, number] {
  const weights = selectiveWeights(rgb[0], rgb[1], rgb[2]);
  let total = 0;
  for (const color of SELECTIVE_COLORS) total += weights[color];
  const whole = Math.max(1, total);
  const out: [number, number, number] = [rgb[0], rgb[1], rgb[2]];
  for (const { color, shift } of shifts) {
    const amount = weights[color] / whole;
    if (!amount) continue;
    const k = shift.black / 100;
    for (let c = 0; c < 3; c++) {
      // Ink is 1 − value: more cyan takes red away.
      const ink = shift[INKS[c]] / 100;
      const scale = relative ? Math.max(0, 1 - rgb[c]) : Math.max(1, rgb[c]);
      const change = Math.max(
        Math.min(-rgb[c], 0),
        Math.min(Math.max(1 - rgb[c], 0), ((-1 - ink) * k - ink) * scale),
      );
      out[c] += change * amount;
    }
  }
  return out;
}

export function selectiveColor(
  data: Uint8ClampedArray,
  settings: SelectiveColorSettings,
): void {
  if (isNeutralSelective(settings)) return;
  const shifts = selectiveShifts(settings);
  const rgb = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    rgb[0] = data[i] / 255;
    rgb[1] = data[i + 1] / 255;
    rgb[2] = data[i + 2] / 255;
    const out = selectiveColorOf(rgb, shifts, settings.relative);
    data[i] = out[0] * 255;
    data[i + 1] = out[1] * 255;
    data[i + 2] = out[2] * 255;
  }
}
