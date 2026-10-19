import {
  byteOfLinear,
  linearOfOklab,
  oklabOf,
  rgbOfHex,
  toLinear,
} from '../core/color-space';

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
  /** 0–100: how far from the picked color the change reaches. */
  range: number;
};

const smooth = (low: number, high: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

/** Whether it changes anything. */
export const movesColor = (point: PointColor) =>
  point.hue !== 0 || point.saturation !== 0 || point.lightness !== 0;

/** The change as a function of an sRGB color (0–1 each), to bake into a table. */
export function pointColorFunction(
  point: PointColor,
): (rgb: number[]) => number[] {
  const target = [0, 0, 0];
  const [tr, tg, tb] = rgbOfHex(point.color);
  oklabOf(toLinear(tr / 255), toLinear(tg / 255), toLinear(tb / 255), target);
  const inner = 0.015 + (point.range / 100) * 0.1;
  const outer = inner * 2 + 0.02;
  const turn = (point.hue * Math.PI) / 180;
  const lab = [0, 0, 0];
  const out = [0, 0, 0];
  return ([r, g, b]) => {
    oklabOf(toLinear(r), toLinear(g), toLinear(b), lab);
    const dist = Math.hypot(
      (lab[0] - target[0]) * 0.5,
      lab[1] - target[1],
      lab[2] - target[2],
    );
    const w = 1 - smooth(inner, outer, dist);
    if (w <= 0) return [r, g, b];
    const chroma =
      Math.hypot(lab[1], lab[2]) *
      Math.max(0, 1 + (point.saturation / 100) * w);
    const hue = Math.atan2(lab[2], lab[1]) + turn * w;
    const light = lab[0] + (point.lightness / 100) * 0.25 * w;
    linearOfOklab(light, chroma * Math.cos(hue), chroma * Math.sin(hue), out);
    return out.map((v) => byteOfLinear(Math.min(1, Math.max(0, v))) / 255);
  };
}
