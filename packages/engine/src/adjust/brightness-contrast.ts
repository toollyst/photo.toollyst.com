import { curveFunction } from '../core/color/curve';

/*
 * Photoshop's Brightness/Contrast, both ways it has had. Photoshop doesn't
 * say what its curves are; these are fitted to pictures it made, within a
 * level on average.
 *
 * The one of today bends a curve that leaves black and white where they
 * are: brightness multiplies the darker tones and rounds off toward white
 * (to darken is the same curve the other way round), then contrast is a
 * free curve through two points a quarter in from each end. The legacy one
 * is straight: brightness adds, contrast turns the line round the middle.
 * What is past white or below black goes straight on. Pure.
 */

export type BrightnessContrast = {
  /** −150–150 (legacy: −100–100). */
  brightness: number;
  /** −50–100 (legacy: −100–100). */
  contrast: number;
  legacy: boolean;
};

export const isNeutralBrightness = ({
  brightness,
  contrast,
}: BrightnessContrast) => brightness === 0 && contrast === 0;

/** Tones raised by `brightness` (above 0): straight as far as `knee`, then rounded off to white. */
function raised(brightness: number): (x: number) => number {
  const gain = 2 ** (brightness / 110);
  const stops = Math.log(gain);
  const knee = 0.625 - 0.07 * stops;
  const from = knee / gain;
  // How steep the rest starts for the two to meet without a corner.
  const slope = (gain * (1 - from)) / (1 - knee);
  const share = 0.95 - 0.83 * stops;
  return (x) => {
    if (x <= from) return gain * x;
    const t = (x - from) / (1 - from);
    const wide = (slope * t) / (1 + (slope - 1) * t);
    const tight = 1 - (1 - t) ** slope;
    return knee + (1 - knee) * (share * wide + (1 - share) * tight);
  };
}

/** Where the rising `curve` (0 to 0, 1 to 1) comes to `y`. */
function undone(curve: (x: number) => number, y: number): number {
  let [low, high] = [0, 1];
  // Past what a 32-bit float tells apart.
  for (let i = 0; i < 26; i++) {
    const middle = (low + high) / 2;
    if (curve(middle) < y) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** Of 255: where contrast takes hold, and how far all of it moves that. */
const QUARTER = 63 / 255;
const MOST = 25 / 255;

/** The line the legacy way puts tones through: `v × gain + add`. */
export function legacyLine({ brightness, contrast }: BrightnessContrast) {
  const middle = 127 / 255;
  const shift = brightness / 255;
  if (contrast > 0) {
    // All of it parts black from white at the middle.
    const gain = 100 / Math.max(0.1, 100 - contrast);
    return { gain, add: (shift - middle) * gain + middle };
  }
  const gain = (100 + contrast) / 100;
  return { gain, add: middle - middle * gain + shift };
}

/** What a tone (0–1, and past it) becomes. */
export function brightnessCurve(
  settings: BrightnessContrast,
): (v: number) => number {
  const { brightness, contrast, legacy } = settings;
  if (legacy) {
    const { gain, add } = legacyLine(settings);
    return (v) => v * gain + add;
  }
  const up = brightness === 0 ? null : raised(Math.abs(brightness));
  const reach = (contrast / 100) * MOST;
  const bent = curveFunction(
    [0, 0, QUARTER, QUARTER - reach, 1 - QUARTER, 1 - QUARTER + reach, 1, 1],
    true,
  );
  return (v) => {
    if (v <= 0 || v >= 1) return v;
    const lit = !up ? v : brightness > 0 ? up(v) : undone(up, v);
    return contrast === 0 ? lit : bent(lit);
  };
}

/** `data` (RGBA bytes) through it, in place. */
export function brightenPixels(
  data: Uint8ClampedArray,
  settings: BrightnessContrast,
) {
  const curve = brightnessCurve(settings);
  const table = Uint8ClampedArray.from({ length: 256 }, (_, v) =>
    Math.round(curve(v / 255) * 255),
  );
  for (let i = 0; i < data.length; i += 4) {
    data[i] = table[data[i]];
    data[i + 1] = table[data[i + 1]];
    data[i + 2] = table[data[i + 2]];
  }
}
