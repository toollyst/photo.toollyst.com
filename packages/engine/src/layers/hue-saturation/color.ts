import { hclOf, rgbOfHcl, roomAt } from '../hue/color';

/*
 * Photoshop's Hue/Saturation on one color in floats: what is set for all
 * colors, and for each of six ranges of hue on top, a range full between
 * its inner edges and fading to its outer ones. Photoshop doesn't say how
 * the two meet; this is fitted to pictures it made, within a level on
 * average:
 *
 * - The lightness of all moves each channel toward white or black; a
 *   range's moves them toward the color's own brightest or darkest
 *   channel, so it ends at white or black only through its gray.
 * - Saturation scales HSL's: below 0 by what is left, above it by
 *   1 / (1 − s), so all of it takes any color as far as it goes. A color
 *   is not taken past HSL's 1, where it would turn into another as the
 *   screen clips it; one past it already is left there.
 * - Hues add.
 *
 * Pure; the same on the 8-bit engine, the GPU (`gpu.ts`) and the bench.
 */

export const HUE_RANGES = [
  { id: 'reds', label: 'Reds', edges: [315, 345, 15, 45] },
  { id: 'yellows', label: 'Yellows', edges: [15, 45, 75, 105] },
  { id: 'greens', label: 'Greens', edges: [75, 105, 135, 165] },
  { id: 'cyans', label: 'Cyans', edges: [135, 165, 195, 225] },
  { id: 'blues', label: 'Blues', edges: [195, 225, 255, 285] },
  { id: 'magentas', label: 'Magentas', edges: [255, 285, 315, 345] },
] as const;

/** One range as the math has it: shares of the wheel, and −1–1. */
type Range = {
  /** Where it starts on the wheel; then how far on it is full, no longer full, and over. */
  from: number;
  full: number;
  fades: number;
  to: number;
  hue: number;
  /** What it adds to how much of the saturation is kept (0: as it was). */
  saturation: number;
  lightness: number;
};

export type HueSaturation = {
  hue: number;
  /** Times the saturation there is. */
  saturation: number;
  lightness: number;
  ranges: readonly Range[];
};

const turn = (n: number) => n - Math.floor(n);

/** How many times a saturation of −100–100 makes of what there is. */
const times = (saturation: number) =>
  saturation > 0
    ? 1 / Math.max(1 / 255, 1 - saturation / 100)
    : 1 + saturation / 100;

/** The layer's values as the math has them; the ranges that change nothing left out. */
export function hueSaturationOf(
  props: Readonly<Record<string, unknown>>,
): HueSaturation {
  const number = (key: string) => Number(props[key] ?? 0);
  const ranges: Range[] = [];
  for (const { id } of HUE_RANGES) {
    const [hue, saturation, lightness] = ['Hue', 'Saturation', 'Lightness'].map(
      (end) => number(id + end),
    );
    if (!hue && !saturation && !lightness) continue;
    const from = number(`${id}From`) / 360;
    const on = (end: string) => turn(number(id + end) / 360 - from);
    ranges.push({
      from,
      full: on('Full'),
      fades: on('Fades'),
      to: on('To'),
      hue: hue / 360,
      saturation: times(saturation) - 1,
      lightness: lightness / 100,
    });
  }
  return {
    hue: number('hue') / 360,
    saturation: times(number('saturation')),
    lightness: number('lightness') / 100,
    ranges,
  };
}

export const isNeutralHueSaturation = (settings: HueSaturation) =>
  !settings.hue &&
  settings.saturation === 1 &&
  !settings.lightness &&
  !settings.ranges.length;

/** How much of a range a hue (0–1) has. */
export function inRange(hue: number, range: Range): number {
  const at = turn(hue - range.from);
  if (at < range.full) return at / range.full;
  if (at <= range.fades) return 1;
  return at < range.to ? (range.to - at) / (range.to - range.fades) : 0;
}

/** Toward white or black; light past white, or below black, is not brought back. */
const moved = (v: number, by: number) =>
  by > 0 ? v + Math.max(0, 1 - v) * by : v + Math.max(0, v) * by;

/** `rgb` (straight, 0–1 and past it) as the settings change it. */
export function hueSaturationColor(
  rgb: readonly number[],
  settings: HueSaturation,
): number[] {
  const lit = rgb.map((v) => moved(v, settings.lightness));
  const [hue, chroma, light] = hclOf(lit[0], lit[1], lit[2]);
  let by = settings.hue;
  let keeps = 1;
  let toward = 0;
  for (const range of settings.ranges) {
    const share = inRange(hue, range);
    by += range.hue * share;
    keeps += range.saturation * share;
    toward += range.lightness * share;
  }
  toward = Math.min(1, Math.max(-1, toward));
  // Toward its brightest or darkest channel: the others follow, so its
  // chroma shrinks by as much as it moves.
  const left = chroma * (1 - Math.abs(toward));
  const at = light + (toward * chroma) / 2;
  const scaled = left * Math.max(0, keeps) * settings.saturation;
  const d = Math.min(scaled, Math.max(left, roomAt(at)));
  return rgbOfHcl(turn(hue + by), d, at);
}
