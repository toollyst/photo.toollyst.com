import { rgbOfLab } from './color-space';

/*
 * Photoshop's Noise gradient: colors chosen at random, within ranges, along
 * the gradient. Each channel of a color model (RGB, HSB or Lab) wanders
 * between its low and high through points spaced by the roughness (smooth
 * at 0, many abrupt bands at 100); Restrict Colors keeps them from
 * oversaturating, Add Transparency lets the alpha wander too. The seed
 * picks one gradient of the many (Randomize). Pure.
 */

export const NOISE_MODELS = ['rgb', 'hsb', 'lab'] as const;
export type NoiseModel = (typeof NOISE_MODELS)[number];

export type NoiseGradient = {
  /** 0 smooth, 100 rough. */
  roughness: number;
  model: NoiseModel;
  /** Each channel's range, 0–100 of its scale (hue round the wheel; a and b −128–127). */
  low: readonly [number, number, number];
  high: readonly [number, number, number];
  /** Keeps colors from oversaturating. */
  restrict: boolean;
  /** Lets the alpha wander too. */
  transparency: boolean;
  seed: number;
};

/** Saturation Restrict Colors keeps under (HSB, 0–1). */
const RESTRICT = 0.8;

const seeded = (seed: number) => {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** A channel's 256 values (0–1) wandering between `low` and `high` (0–1). */
function wander(
  random: () => number,
  roughness: number,
  low: number,
  high: number,
): Float32Array {
  const points = 2 + Math.round((roughness / 100) * 62);
  const at = Array.from(
    { length: points },
    () => low + (high - low) * random(),
  );
  // Smooth bends while it is gentle, straight runs (sharper bands) when rough.
  const ease = 1 - roughness / 100;
  const out = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const place = (i / 255) * (points - 1);
    const k = Math.min(points - 2, Math.floor(place));
    const t = place - k;
    const eased = t + ease * (t * t * (3 - 2 * t) - t);
    out[i] = at[k] + (at[k + 1] - at[k]) * eased;
  }
  return out;
}

function rgbOfHsb(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h * 6) % 6;
    return v * 255 * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return [f(5), f(3), f(1)];
}

/** A color's saturation held under RESTRICT, its hue and brightness kept. */
function restricted([r, g, b]: number[]): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (!max || (max - min) / max <= RESTRICT) return [r, g, b];
  const floor = max * (1 - RESTRICT);
  const k = (max - floor) / (max - min);
  return [floor + (r - min) * k, floor + (g - min) * k, floor + (b - min) * k];
}

const clamp = (n: number) => Math.max(0, Math.min(100, n)) / 100;

/** The gradient's 256 straight RGBA colors, start to end. */
export function noiseRamp(gradient: NoiseGradient): Uint8ClampedArray {
  const random = seeded(Math.round(gradient.seed));
  const roughness = Math.max(0, Math.min(100, gradient.roughness));
  const channels = [0, 1, 2].map((c) =>
    wander(
      random,
      roughness,
      clamp(Math.min(gradient.low[c], gradient.high[c])),
      clamp(Math.max(gradient.low[c], gradient.high[c])),
    ),
  );
  const alpha = gradient.transparency ? wander(random, roughness, 0, 1) : null;
  const out = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const [x, y, z] = channels.map((channel) => channel[i]);
    let rgb: number[];
    if (gradient.model === 'hsb') rgb = rgbOfHsb(x % 1, y, z);
    else if (gradient.model === 'lab')
      rgb = rgbOfLab(x * 100, y * 255 - 128, z * 255 - 128);
    else rgb = [x * 255, y * 255, z * 255];
    if (gradient.restrict) rgb = restricted(rgb);
    out.set(
      [rgb[0], rgb[1], rgb[2], alpha ? alpha[i] * 255 : 255].map(Math.round),
      i * 4,
    );
  }
  return out;
}
