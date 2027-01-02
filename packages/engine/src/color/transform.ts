import { D50, inverse, type Mat3, transform } from '../core/color/color-space';
import type { ColorProfile, Intent } from './icc';

/*
 * Converting colors from one profile to another, as a color management
 * module does: through the PCS with a rendering intent, absolute
 * colorimetric keeping the paper's own white, and black point compensation
 * mapping one black onto the other (Adobe's, ISO 18619). For pictures the
 * conversion is baked once into a table over RGB and read per pixel.
 */

export type ConvertOptions = {
  intent: Intent;
  /** Black point compensation: the source's black becomes the destination's. */
  blackPoint?: boolean;
};

/** CIE L* (0–100) of a PCS Y, and back. */
const lightness = (y: number) =>
  y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
const luminance = (l: number) =>
  l > 8 ? ((l + 16) / 116) ** 3 : (27 / 24389) * l;

/** A neutral of the PCS by its lightness. */
const neutral = (l: number) => {
  const y = luminance(l);
  return D50.map((d) => d * y);
};

/** The black version 4 profiles' perceptual tables are made for (PCS Y). */
const PERCEPTUAL_BLACK = 0.0034731;

const isV4Perceptual = ({ spec }: ColorProfile, intent: Intent) =>
  spec.version === 4 && (intent === 'perceptual' || intent === 'saturation');

/** No black counts as lighter than this L*. */
const LIGHTEST_BLACK = 50;

/** The black a profile is read with: PCS Y (0–1) of the darkest its device makes. */
export function sourceBlack(profile: ColorProfile, intent: Intent): number {
  const { spec, channels } = profile;
  if (spec.model === 'lab') return 0;
  if (isV4Perceptual(profile, intent) && !spec.shaper) return PERCEPTUAL_BLACK;
  if (spec.model === 'cmyk') {
    // The ink it puts down for black, as it looks: four full inks are never printed.
    const ink = profile.fromPcs('perceptual')([0, 0, 0]);
    const l = lightness(Math.max(0, profile.toPcs('relative')(ink)[1]));
    return luminance(Math.min(LIGHTEST_BLACK, l));
  }
  const black = profile.toPcs(intent)(new Array(channels).fill(0))[1];
  return luminance(Math.min(LIGHTEST_BLACK, lightness(Math.max(0, black))));
}

const RAMP = 256;

/** Where a parabola through the points (least squares) meets zero, nearest its left end. */
function parabolaZero(xs: number[], ys: number[]): number {
  // The normal equations of y = a x² + b x + c.
  const sums = [0, 1, 2, 3, 4].map((n) =>
    xs.reduce((sum, x) => sum + x ** n, 0),
  );
  const [t0, t1, t2] = [0, 1, 2].map((n) =>
    xs.reduce((sum, x, i) => sum + ys[i] * x ** n, 0),
  );
  const m: Mat3 = [
    ...[sums[4], sums[3], sums[2]],
    ...[sums[3], sums[2], sums[1]],
    ...[sums[2], sums[1], sums[0]],
  ] as unknown as Mat3;
  const within = (x: number) => Math.min(LIGHTEST_BLACK, Math.max(0, x));
  const [a, b, c] = transform(inverse(m), [t2, t1, t0]);
  if (Math.abs(a) < 1e-10) return within(-c / b);
  const under = b * b - 4 * a * c;
  if (under <= 0) return 0;
  return within((-b + Math.sqrt(under)) / (2 * a));
}

/**
 * The black a profile is written with (ISO 18619): what its tables make of
 * a black ramp says where they stop getting darker, as many of them already
 * bring black up themselves. PCS Y, 0–1.
 */
export function destinationBlack(
  profile: ColorProfile,
  intent: Intent,
): number {
  const { spec } = profile;
  if (spec.model === 'lab') return 0;
  if (isV4Perceptual(profile, intent) && !spec.shaper) return PERCEPTUAL_BLACK;
  const hasTables = !!(spec.tables.B2A0 ?? spec.tables.B2A1);
  if (!hasTables) return sourceBlack(profile, intent);
  const colorimetric = intent === 'relative' || intent === 'absolute';
  const there = profile.fromPcs(intent);
  const back = profile.toPcs('relative');
  const ramp = Array.from({ length: RAMP }, (_, i) =>
    lightness(Math.max(0, back(there(neutral((i / (RAMP - 1)) * 100)))[1])),
  );
  for (let i = RAMP - 2; i >= 0; i--) ramp[i] = Math.min(ramp[i], ramp[i + 1]);
  const [low, high] = [ramp[0], ramp[RAMP - 1]];
  if (low >= high) return 0;
  const at = (i: number) => (i / (RAMP - 1)) * 100;
  if (
    colorimetric &&
    ramp.every(
      (l, i) => at(i) <= low + 0.2 * (high - low) || Math.abs(at(i) - l) < 4,
    )
  ) {
    return sourceBlack(profile, 'relative');
  }
  const [from, to] = colorimetric ? [0.1, 0.5] : [0.03, 0.25];
  const xs: number[] = [];
  const ys: number[] = [];
  ramp.forEach((l, i) => {
    const y = (l - low) / (high - low);
    if (y < from || y >= to) return;
    xs.push(at(i));
    ys.push(y);
  });
  return xs.length < 3 ? 0 : luminance(parabolaZero(xs, ys));
}

/**
 * How PCS XYZ moves between two profiles, each channel scaled then offset:
 * absolute colorimetric keeps the source's paper white, black point
 * compensation maps one black onto the other; null when it stays.
 */
export function pcsMapping(
  from: ColorProfile,
  to: ColorProfile,
  { intent, blackPoint = false }: ConvertOptions,
): { scale: number[]; offset: number[] } | null {
  if (intent === 'absolute') {
    return {
      scale: D50.map(
        (d, i) => (from.spec.white[i] / d) * (d / to.spec.white[i]),
      ),
      offset: [0, 0, 0],
    };
  }
  if (!blackPoint) return null;
  const bs = sourceBlack(from, intent);
  const bd = destinationBlack(to, intent);
  if (Math.abs(bs - bd) < 1e-4 || bs >= 1) return null;
  const scale = (1 - bd) / (1 - bs);
  return {
    scale: [scale, scale, scale],
    offset: D50.map((d) => (bd - bs * scale) * d),
  };
}

/** A conversion of device values (0–1) from one profile to another. */
export function colorTransform(
  from: ColorProfile,
  to: ColorProfile,
  options: ConvertOptions,
): (device: ArrayLike<number>) => number[] {
  const toPcs = from.toPcs(options.intent);
  const fromPcs = to.fromPcs(options.intent);
  const mapping = pcsMapping(from, to, options);
  if (!mapping) return (device) => fromPcs(toPcs(device));
  const { scale, offset } = mapping;
  return (device) =>
    fromPcs(toPcs(device).map((v, i) => v * scale[i] + offset[i]));
}

/** A conversion over RGB input baked into a `size`³ table of 3-channel results, red slowest. */
export type BakedRgb = { size: number; outputs: number; data: Float32Array };

export function bakeRgb(
  convert: (rgb: number[]) => number[],
  outputs: number,
  size = 33,
): BakedRgb {
  const data = new Float32Array(size ** 3 * outputs);
  let k = 0;
  const step = 1 / (size - 1);
  for (let r = 0; r < size; r++)
    for (let g = 0; g < size; g++)
      for (let b = 0; b < size; b++) {
        const out = convert([r * step, g * step, b * step]);
        for (let o = 0; o < outputs; o++) data[k++] = out[o];
      }
  return { size, outputs, data };
}

/**
 * A baked table at an RGB color (0–1 each), tetrahedral as color engines
 * read them: between the four points of the cell's tetrahedron.
 */
export function readBaked(
  { size, outputs, data }: BakedRgb,
  r: number,
  g: number,
  b: number,
  out: number[],
) {
  const n = size - 1;
  const fr = Math.min(n, Math.max(0, r * n));
  const fg = Math.min(n, Math.max(0, g * n));
  const fb = Math.min(n, Math.max(0, b * n));
  const ir = Math.min(n - 1, Math.floor(fr));
  const ig = Math.min(n - 1, Math.floor(fg));
  const ib = Math.min(n - 1, Math.floor(fb));
  const dr = fr - ir;
  const dg = fg - ig;
  const db = fb - ib;
  // Steps through the table, and the cell's corner nearest black.
  const sr = size * size * outputs;
  const sg = size * outputs;
  const c0 = ir * sr + ig * sg + ib * outputs;
  const c3 = c0 + sr + sg + outputs;
  let c1: number;
  let c2: number;
  let most: number;
  let middle: number;
  let least: number;
  if (dr >= dg) {
    if (dg >= db) {
      c1 = c0 + sr;
      c2 = c1 + sg;
      most = dr;
      middle = dg;
      least = db;
    } else if (dr >= db) {
      c1 = c0 + sr;
      c2 = c1 + outputs;
      most = dr;
      middle = db;
      least = dg;
    } else {
      c1 = c0 + outputs;
      c2 = c1 + sr;
      most = db;
      middle = dr;
      least = dg;
    }
  } else if (db >= dg) {
    c1 = c0 + outputs;
    c2 = c1 + sg;
    most = db;
    middle = dg;
    least = dr;
  } else if (db >= dr) {
    c1 = c0 + sg;
    c2 = c1 + outputs;
    most = dg;
    middle = db;
    least = dr;
  } else {
    c1 = c0 + sg;
    c2 = c1 + sr;
    most = dg;
    middle = dr;
    least = db;
  }
  const w1 = most - middle;
  const w2 = middle - least;
  const w3 = least;
  const w0 = 1 - w1 - w2 - w3;
  for (let o = 0; o < outputs; o++)
    out[o] =
      w0 * data[c0 + o] +
      w1 * data[c1 + o] +
      w2 * data[c2 + o] +
      w3 * data[c3 + o];
}

/** Runs a baked RGB → RGB table over RGBA bytes in place (alpha kept). */
export function applyBakedRgb(pixels: Uint8ClampedArray, baked: BakedRgb) {
  const out = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    readBaked(
      baked,
      pixels[i] / 255,
      pixels[i + 1] / 255,
      pixels[i + 2] / 255,
      out,
    );
    pixels[i] = out[0] * 255 + 0.5;
    pixels[i + 1] = out[1] * 255 + 0.5;
    pixels[i + 2] = out[2] * 255 + 0.5;
  }
}
