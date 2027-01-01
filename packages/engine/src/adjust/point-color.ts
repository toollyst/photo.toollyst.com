import {
  byteOfLinear,
  linearOfOklab,
  oklabOf,
  rgbOfHex,
  toLinear,
} from '../core/color/color-space';

/*
 * One color moved, as Lightroom's Point Color and Photoshop's Replace
 * Color do: the colors near a picked one (in Oklab, lightness counting
 * half) shifted in hue, saturation and lightness, fully within the range
 * and fading out beyond it. Pure: a function over sRGB 0–1.
 */

export type PointColor = {
  /** The picked color, `#rrggbb`. */
  color: string;
  /** Degrees, −180–180. */
  hue: number;
  /** −100–100: −100 takes the color out. */
  saturation: number;
  /** −100–100. */
  lightness: number;
  /** −100–100: −100 makes those near it of its hue and strength, 100 doubles how far apart they are. */
  variance?: number;
  /** 0–100: how far from the picked color the change reaches. */
  range: number;
};

const smooth = (low: number, high: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

/** Whether it changes anything. */
export const movesColor = (point: PointColor) =>
  point.hue !== 0 ||
  point.saturation !== 0 ||
  point.lightness !== 0 ||
  !!point.variance;

/**
 * The numbers the move works from: the picked color in Oklab, the range's
 * inner and outer distance, the hue's turn in radians, and the
 * saturation and lightness as shares (−1–1).
 */
export function pointColorNumbers(point: PointColor) {
  const target = [0, 0, 0];
  const [tr, tg, tb] = rgbOfHex(point.color);
  oklabOf(toLinear(tr / 255), toLinear(tg / 255), toLinear(tb / 255), target);
  const inner = 0.015 + (point.range / 100) * 0.1;
  return {
    target,
    inner,
    outer: inner * 2 + 0.02,
    turn: (point.hue * Math.PI) / 180,
    saturation: point.saturation / 100,
    lightness: point.lightness / 100,
    variance: (point.variance ?? 0) / 100,
  };
}

/** How near a color in Oklab is to the picked one: 1 within the range, fading to 0 past it. */
const nearness = (
  lab: readonly number[],
  { target, inner, outer }: ReturnType<typeof pointColorNumbers>,
) =>
  1 -
  smooth(
    inner,
    outer,
    Math.hypot(
      (lab[0] - target[0]) * 0.5,
      lab[1] - target[1],
      lab[2] - target[2],
    ),
  );

/** How much of the change a color in linear light takes (0–1), whatever the change is. */
export function pointColorReach(
  point: PointColor,
): (r: number, g: number, b: number) => number {
  const numbers = pointColorNumbers(point);
  const lab = [0, 0, 0];
  return (r, g, b) => {
    oklabOf(r, g, b, lab);
    return nearness(lab, numbers);
  };
}

/**
 * The move as a function of a color in linear light: the moved color in
 * linear light, unclipped, or null where the color is out of range.
 */
export function pointColorMove(
  point: PointColor,
): (light: readonly number[]) => number[] | null {
  const numbers = pointColorNumbers(point);
  const { turn, saturation, lightness, variance, target } = numbers;
  const lab = [0, 0, 0];
  return ([r, g, b]) => {
    oklabOf(r, g, b, lab);
    const w = nearness(lab, numbers);
    if (w <= 0) return null;
    // Nearer the picked one, or farther from it, first.
    if (variance) {
      const apart = 1 + variance * w;
      lab[1] = target[1] + (lab[1] - target[1]) * apart;
      lab[2] = target[2] + (lab[2] - target[2]) * apart;
    }
    const held = Math.hypot(lab[1], lab[2]);
    const chroma = held * Math.max(0, 1 + saturation * w);
    // A gray has no hue to turn (the shader's atan2(0, 0) is undefined).
    const hue = (held === 0 ? 0 : Math.atan2(lab[2], lab[1])) + turn * w;
    const light = lab[0] + lightness * 0.25 * w;
    const out = [0, 0, 0];
    linearOfOklab(light, chroma * Math.cos(hue), chroma * Math.sin(hue), out);
    return out;
  };
}

/** The change as a function of an sRGB color (0–1 each), to bake into a table. */
export function pointColorFunction(
  point: PointColor,
): (rgb: number[]) => number[] {
  const move = pointColorMove(point);
  return ([r, g, b]) => {
    const out = move([toLinear(r), toLinear(g), toLinear(b)]);
    if (!out) return [r, g, b];
    return out.map((v) => byteOfLinear(Math.min(1, Math.max(0, v))) / 255);
  };
}
