/*
 * Photoshop's Brightness/Contrast, both ways it has had. Photoshop doesn't
 * say what its curves are; these are fitted to pictures it made, within a
 * third of a level of 255 on average.
 *
 * The one of today bends a curve that leaves black and white where they
 * are: brightness multiplies the darker tones and rounds off toward white
 * (to darken is the same curve the other way round), then contrast moves
 * tones away from the middle or to it, most a quarter in from each end.
 * The legacy one is straight: brightness adds, contrast turns the line
 * round the middle. What is past white or below black goes straight on.
 * Pure.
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

/** How far tones are raised straight, before they round off to white. */
const KNEE = 0.5;

/**
 * Tones moved by `brightness`: raised, as far as `KNEE`, in a straight line
 * from black, then along a cubic Bézier that leaves at the line's slope and
 * comes to white ever flatter; lowered, by the same curve read the other
 * way round.
 */
function lit(brightness: number): (v: number) => number {
  const gain = 2 ** (Math.abs(brightness) / 110);
  const stops = Math.log(gain);
  const from = KNEE / gain;
  const out = (0.287 - 0.048 * stops) * (1 - from);
  const back = (0.255 + 0.36 * stops) * (1 - from);
  const flat = 1 / (1 + 17.8 * (gain - 1));
  const across = [from, from + out, 1 - back, 1];
  const up = [KNEE, KNEE + gain * out, 1 - flat * back, 1];
  const [given, made] = brightness > 0 ? [across, up] : [up, across];
  const slope = brightness > 0 ? gain : 1 / gain;
  return (v) => {
    if (v <= given[0]) return v * slope;
    // Both ways along it only rise.
    let [low, high] = [0, 1];
    // Past what a 32-bit float tells apart.
    for (let i = 0; i < 26; i++) {
      const middle = (low + high) / 2;
      if (bezierAt(given, middle) < v) low = middle;
      else high = middle;
    }
    return bezierAt(made, (low + high) / 2);
  };
}

const bezierAt = ([a, b, c, d]: readonly number[], t: number) => {
  const s = 1 - t;
  return s * s * s * a + 3 * s * s * t * b + 3 * s * t * t * c + t * t * t * d;
};

/** Tones parted (`contrast` above 0) or drawn together round the middle, a parabola to each side of it. */
function parted(v: number, contrast: number): number {
  const near = Math.min(v, 1 - v);
  const moved = near - (contrast / 100) * 1.5 * near * (0.5 - near);
  return v < 0.5 ? moved : 1 - moved;
}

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
  const light = brightness === 0 ? (v: number) => v : lit(brightness);
  return (v) =>
    v <= 0 || v >= 1 ? v : parted(Math.min(1, light(v)), contrast);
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
