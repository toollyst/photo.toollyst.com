import {
  byteOfLinear,
  diagonal,
  LINEAR_OF_BYTE,
  linearOfOklab,
  luminanceOf,
  type Mat3,
  multiply,
  oklabOf,
  type Rgb,
  transform,
} from './color-space';

/*
 * Lightroom's Calibration: the red, green and blue primaries each turned in
 * hue and pushed in saturation, and a green–magenta tint in the shadows.
 * The primaries move as one 3×3 matrix in linear light, scaled so white
 * stays white (as a camera profile's matrix is), so grays never take a cast.
 * Pure: no canvas.
 */

/** Each −100–100; all 0 changes nothing. */
export type Calibration = {
  shadowsTint: number;
  redHue: number;
  redSaturation: number;
  greenHue: number;
  greenSaturation: number;
  blueHue: number;
  blueSaturation: number;
};

/** How far a primary's hue turns at ±100: 30°, towards the next primary. */
const MAX_TURN = Math.PI / 6;
/** How far its saturation goes at ±100: a quarter of it to 1¾. */
const MAX_PUSH = 0.75;
/** How strong the shadows tint is at ±100, in the darkest shadows. */
const MAX_TINT = 0.3;

/** A primary in linear light, its hue turned and its chroma scaled. */
function moved(primary: Rgb, hue: number, saturation: number): Rgb {
  const lab = [0, 0, 0];
  oklabOf(primary[0], primary[1], primary[2], lab);
  const turn = (hue / 100) * MAX_TURN;
  const scale = 1 + (saturation / 100) * MAX_PUSH;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const out = [0, 0, 0];
  linearOfOklab(
    lab[0],
    (lab[1] * cos - lab[2] * sin) * scale,
    (lab[1] * sin + lab[2] * cos) * scale,
    out,
  );
  return out as Rgb;
}

function inverse(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-9) return null;
  return [
    A / det,
    (c * h - b * i) / det,
    (b * f - c * e) / det,
    B / det,
    (a * i - c * g) / det,
    (c * d - a * f) / det,
    C / det,
    (b * g - a * h) / det,
    (a * e - b * d) / det,
  ];
}

/**
 * The linear-light matrix the primaries' settings make: its columns are the
 * moved primaries, each scaled so that white comes out white.
 */
export function calibrationMatrix(settings: Calibration): Mat3 {
  const red = moved([1, 0, 0], settings.redHue, settings.redSaturation);
  const green = moved([0, 1, 0], settings.greenHue, settings.greenSaturation);
  const blue = moved([0, 0, 1], settings.blueHue, settings.blueSaturation);
  const columns: Mat3 = [
    red[0],
    green[0],
    blue[0],
    red[1],
    green[1],
    blue[1],
    red[2],
    green[2],
    blue[2],
  ];
  const back = inverse(columns);
  if (!back) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  return multiply(columns, diagonal(transform(back, [1, 1, 1])));
}

/** Whether the settings change nothing. */
export const isNeutralCalibration = (settings: Calibration) =>
  !settings.shadowsTint &&
  !settings.redHue &&
  !settings.redSaturation &&
  !settings.greenHue &&
  !settings.greenSaturation &&
  !settings.blueHue &&
  !settings.blueSaturation;

/** How strong the shadows tint is in the darkest shadows (`calibratePixels`). */
export const shadowsTintOf = (settings: Calibration) =>
  (settings.shadowsTint / 100) * MAX_TINT;

/**
 * How much of the shadows tint a light of luminance `y` takes: all at
 * black (and below), none from white on. Past white `1 − ∛y` turns
 * negative, and squared it would tint the brightest light again (on the
 * GPU, a negative base to a power is NaN; RT-128).
 */
export const shadowShare = (y: number) =>
  (1 - Math.cbrt(Math.min(1, Math.max(0, y)))) ** 2;

/**
 * One color in linear light (any number) calibrated, in floats: the
 * primaries' matrix `m`, then the shadows `tint` (`shadowsTintOf`). What
 * the GPU works out for each pixel; `out` is written and returned.
 */
export function calibratedLight(
  [r, g, b]: readonly number[],
  m: Mat3,
  tint: number,
  out: number[] = [0, 0, 0],
): number[] {
  out[0] = m[0] * r + m[1] * g + m[2] * b;
  out[1] = m[3] * r + m[4] * g + m[5] * b;
  out[2] = m[6] * r + m[7] * g + m[8] * b;
  if (tint) {
    // Most in the darkest, none in the lights: magenta takes green away.
    const amount = tint * shadowShare(luminanceOf(out));
    out[0] *= Math.exp(amount / 2);
    out[1] *= Math.exp(-amount);
    out[2] *= Math.exp(amount / 2);
  }
  return out;
}

/** Calibrates RGBA bytes in place. */
export function calibratePixels(
  data: Uint8ClampedArray,
  settings: Calibration,
): void {
  if (isNeutralCalibration(settings)) return;
  const m = calibrationMatrix(settings);
  const tint = shadowsTintOf(settings);
  const light = [0, 0, 0];
  const rgb = [0, 0, 0];
  for (let p = 0; p < data.length; p += 4) {
    light[0] = LINEAR_OF_BYTE[data[p]];
    light[1] = LINEAR_OF_BYTE[data[p + 1]];
    light[2] = LINEAR_OF_BYTE[data[p + 2]];
    calibratedLight(light, m, tint, rgb);
    data[p] = byteOfLinear(rgb[0]);
    data[p + 1] = byteOfLinear(rgb[1]);
    data[p + 2] = byteOfLinear(rgb[2]);
  }
}
