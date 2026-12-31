import { D50 } from '../core/color/color-space';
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

const ZERO = [0, 0, 0, 0];

/** The darkest black a profile makes, as PCS Y (0–1), by the given intent. */
export function blackOf(profile: ColorProfile, intent: Intent): number {
  const { model } = profile.spec;
  if (model === 'lab') return 0;
  const relative = intent === 'absolute' ? 'relative' : intent;
  if (model === 'cmyk') {
    // The ink the profile puts down for black, measured back.
    const ink = profile.fromPcs(relative)([0, 0, 0]);
    return Math.max(0, profile.toPcs('relative')(ink)[1]);
  }
  return Math.max(
    0,
    profile.toPcs(relative)(ZERO.slice(0, profile.channels))[1],
  );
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
  const bs = blackOf(from, intent);
  const bd = blackOf(to, intent);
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
  const at = (x: number, y: number, z: number) =>
    ((ir + x) * size * size + (ig + y) * size + (ib + z)) * outputs;
  const c000 = at(0, 0, 0);
  const c111 = at(1, 1, 1);
  let c1: number;
  let c2: number;
  let w1: number;
  let w2: number;
  let w3: number;
  if (dr >= dg) {
    if (dg >= db) {
      c1 = at(1, 0, 0);
      c2 = at(1, 1, 0);
      [w1, w2, w3] = [dr - dg, dg - db, db];
    } else if (dr >= db) {
      c1 = at(1, 0, 0);
      c2 = at(1, 0, 1);
      [w1, w2, w3] = [dr - db, db - dg, dg];
    } else {
      c1 = at(0, 0, 1);
      c2 = at(1, 0, 1);
      [w1, w2, w3] = [db - dr, dr - dg, dg];
    }
  } else if (db >= dg) {
    c1 = at(0, 0, 1);
    c2 = at(0, 1, 1);
    [w1, w2, w3] = [db - dg, dg - dr, dr];
  } else if (db >= dr) {
    c1 = at(0, 1, 0);
    c2 = at(0, 1, 1);
    [w1, w2, w3] = [dg - db, db - dr, dr];
  } else {
    c1 = at(0, 1, 0);
    c2 = at(1, 1, 0);
    [w1, w2, w3] = [dg - dr, dr - db, db];
  }
  const w0 = 1 - w1 - w2 - w3;
  for (let o = 0; o < outputs; o++)
    out[o] =
      w0 * data[c000 + o] +
      w1 * data[c1 + o] +
      w2 * data[c2 + o] +
      w3 * data[c111 + o];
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
