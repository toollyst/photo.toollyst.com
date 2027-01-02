import { linearOfOklab, oklabOf } from '../color/color-space';

/*
 * How a gradient goes from one color to the next: by the colors' numbers,
 * by light, or as far apart as the eye sees them (Oklab), at one pace or
 * eased in and out of each color as Photoshop's gradients are (its
 * Classic, Perceptual and Linear, at 100% smoothness), or along one smooth
 * line through them all (its Smooth). What paints a gradient (a canvas,
 * SVG, PDF, the GPU) mixes straight between stops, so every other way is
 * given to it as the stops it goes through. Pure.
 */

/** A gradient's color `at` 0–1 of the way along it, ends included; `rgb`: the same unrounded, 0–255, where it was worked out (`mixedStops`). */
export type GradientStop = {
  at: number;
  color: string;
  rgb?: readonly [number, number, number];
};

/** The ways a gradient's colors are mixed. */
const BETWEEN = [
  'plain',
  'even',
  'eased',
  'even-eased',
  'light',
  'light-eased',
  'smooth',
] as const;
export type Between = (typeof BETWEEN)[number];

type Color = readonly [number, number, number];

const lightOf = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const levelOf = (light: number) => {
  const c = Math.min(1, Math.max(0, light));
  return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
};

/** A space colors are mixed in: there from 0–255 channels, and back. */
type Space = { into(rgb: Color): Color; back(mixed: Color): Color };
const PLAIN: Space = { into: (rgb) => rgb, back: (rgb) => rgb };
const LIGHT: Space = {
  into: ([r, g, b]) => [lightOf(r), lightOf(g), lightOf(b)],
  back: ([r, g, b]) => [levelOf(r), levelOf(g), levelOf(b)],
};
const EYE: Space = {
  into(rgb) {
    const lab: [number, number, number] = [0, 0, 0];
    oklabOf(...LIGHT.into(rgb), lab);
    return lab;
  },
  back(lab) {
    const light: [number, number, number] = [0, 0, 0];
    linearOfOklab(...lab, light);
    return LIGHT.back(light);
  },
};

const WAYS: Partial<Record<Between, { space: Space; eased: boolean }>> = {
  even: { space: EYE, eased: false },
  eased: { space: PLAIN, eased: true },
  'even-eased': { space: EYE, eased: true },
  light: { space: LIGHT, eased: false },
  'light-eased': { space: LIGHT, eased: true },
};

/** Half way from one pace to starting and ending level. */
const ease = (t: number) => (t + t * t * (3 - 2 * t)) / 2;

/** So many steps from one color to the next: straight between them it is off by less than a tenth of a level. */
const STEPS = 32;

/** A color's `#rrggbb` channels, 0–255, without how much shows. */
export const channels = (hex: string): [number, number, number] => {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
};

/** How much of a color shows, 0–1. */
export const alphaOf = (color: string) =>
  color === 'transparent'
    ? 0
    : color.length === 9
      ? Number.parseInt(color.slice(7), 16) / 255
      : 1;

const byte = (value: number) => Math.round(value).toString(16).padStart(2, '0');

/** Channels (0–255) as a color: `#rrggbb`, or `#rrggbbaa` when not all of it shows. */
export const hexOf = (rgb: readonly number[], alpha = 1) => {
  const shows = byte(alpha * 255);
  return `#${rgb.map(byte).join('')}${shows === 'ff' ? '' : shows}`;
};

/** Stops in order along the gradient with those the `how` of mixing goes through. */
export function mixedStops(
  stops: GradientStop[],
  how: Between | string,
): GradientStop[] {
  if (how === 'smooth') return splineStops(stops);
  const way = WAYS[how as Between];
  if (!way) return stops;
  const { space, eased } = way;
  return stops.flatMap((stop, index) => {
    const next = stops[index + 1];
    if (!next || next.at <= stop.at || next.color === stop.color) return [stop];
    // A clear one takes its neighbour's color.
    const clear = stop.color === 'transparent' || next.color === 'transparent';
    if (clear && !eased) return [stop];
    const near = stop.color === 'transparent' ? next.color : stop.color;
    const far = next.color === 'transparent' ? stop.color : next.color;
    const a = space.into(channels(near));
    const b = space.into(channels(far));
    const [from, to] = [alphaOf(stop.color), alphaOf(next.color)];
    const made: GradientStop[] = [stop];
    for (let i = 1; i < STEPS; i++) {
      const t = eased ? ease(i / STEPS) : i / STEPS;
      const rgb = space.back([
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ]);
      made.push({
        at: stop.at + ((next.at - stop.at) * i) / STEPS,
        color: hexOf(rgb, from + (to - from) * t),
        rgb: [...rgb],
      });
    }
    return made;
  });
}

/** How far a smooth gradient's line leaves its ends, as shares of the way to its next point: along it, and its color. */
const END_PLACE = 0.75;
const END_COLOR = 0.45;

/**
 * Photoshop's Smooth: one line, bending nowhere at once, through every
 * color and the middle between every two, both its place along the
 * gradient and its color (as the eye sees them) on a cubic curve (Hermite).
 * How much shows goes at one pace.
 */
function splineStops(stops: GradientStop[]): GradientStop[] {
  const known = stops.filter((stop) => stop.color !== 'transparent');
  if (known.length < 2) return stops;
  const knots: number[][] = [];
  for (const stop of known) {
    const knot = [stop.at, ...EYE.into(channels(stop.color))];
    const before = knots.at(-1);
    // A color changing at once has no middle.
    if (before && knot[0] > before[0]) {
      knots.push(knot.map((value, k) => (value + before[k]) / 2));
    }
    knots.push(knot);
  }
  const ways = knots
    .slice(1)
    .map((knot, i) => knot.map((value, k) => value - knots[i][k]));
  const flat = (way: number[]) =>
    way.slice(1).every((value) => Math.abs(value) < 1e-9);
  // Which way the line goes through each knot: what is either side of it,
  // each by the root of the other's length; level in color next to a run of one color.
  const through = knots.map((_, i) => {
    const before = ways[i - 1];
    const after = ways[i];
    if (!before || !after) {
      return (before ?? after).map(
        (value, k) => value * (k ? END_COLOR : END_PLACE),
      );
    }
    const [p, q] = [Math.sqrt(before[0]), Math.sqrt(after[0])];
    const share = p + q > 0 ? q / (p + q) : 0.5;
    const level = flat(before) || flat(after);
    return before.map((value, k) =>
      k && level
        ? 0
        : share * (flat(before) ? 0 : value) +
          (1 - share) * (flat(after) ? 0 : after[k]),
    );
  });
  const shows = (at: number) => {
    const after = stops.findIndex((stop) => stop.at > at);
    if (after <= 0)
      return alphaOf((after ? stops.at(-1) : stops[0])?.color ?? '');
    const [a, b] = [stops[after - 1], stops[after]];
    const t = (at - a.at) / (b.at - a.at);
    return alphaOf(a.color) + (alphaOf(b.color) - alphaOf(a.color)) * t;
  };
  const made: GradientStop[] = [];
  let reached = 0;
  for (const [i, way] of ways.entries()) {
    const steps = way[0] > 0 ? STEPS / 2 : 1;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const point = knots[i].map(
        (value, k) =>
          value +
          way[k] * t * t * (3 - 2 * t) +
          through[i][k] * t * (1 - t) ** 2 +
          through[i + 1][k] * t * t * (t - 1),
      );
      // Uneven colors can bend it past a knot or back on itself.
      reached = Math.max(
        reached,
        Math.min(knots[i + 1][0], Math.max(knots[i][0], point[0])),
      );
      const rgb = EYE.back([point[1], point[2], point[3]]);
      made.push({
        at: reached,
        color: hexOf(rgb, shows(reached)),
        rgb: [...rgb],
      });
    }
  }
  return made;
}
