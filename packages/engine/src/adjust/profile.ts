/*
 * Profiles, as Lightroom's (Adobe Color, Vivid, Portrait, Landscape …): a
 * starting look under every slider of the photo's Basic settings. Ours, made
 * here in code, not Adobe's: each is a few numbers (a tone curve's
 * contrast, how much more or less color, changes by hue), run by the
 * Adjust layer before its sliders: the GPU engine works the formula out
 * for each pixel (`layers/adjust/gpu.ts`), the 8-bit one reads a color
 * table of it (`lutFromFunction`) holding the formula's floats.
 * The work is in Oklab, on light as it is (linear sRGB), so a change of
 * color never brightens or darkens a pixel and white stays white. Amount
 * scales the look's numbers: 0 is none, 100 as made, 200 twice as much.
 * Pure, so it runs on any thread and in tests.
 */

import {
  byteOfLinear,
  LINEAR_OF_BYTE,
  linearOfOklab,
  oklabOf,
  toLinear,
  toSrgb,
} from '../core/color/color-space';
import { applyLut, type LutTable, lutFromFunction } from '../core/color/lut';

export const PROFILES = [
  'standard',
  'vivid',
  'portrait',
  'landscape',
  'neutral',
  'monochrome',
] as const;

export type Profile = (typeof PROFILES)[number];

/** Each profile as people read it. */
export const PROFILE_LABELS: Record<Profile, string> = {
  standard: 'Standard',
  vivid: 'Vivid',
  portrait: 'Portraits',
  landscape: 'Landscapes',
  neutral: 'Neutral',
  monochrome: 'Monochrome',
};

/** A change to the colors around one hue (Oklab, degrees). */
type HueChange = {
  at: number;
  /** How far either side it reaches, in degrees. */
  width: number;
  /** More (+) or less (−) color there: 0.2 is a fifth more. */
  chroma?: number;
  /** Lighter (+) or darker (−) there, in Oklab L, the most colorful most. */
  light?: number;
  /** Turns the hue there, in degrees. */
  turn?: number;
};

type Look = {
  /** The tone curve: more (+) or less (−) contrast round middle gray. */
  contrast: number;
  /** More or less color everywhere: 1 is as it is. */
  chroma: number;
  /** More color in the muted colors only (as Vibrance). */
  muted?: number;
  hues?: HueChange[];
  /** Black and white: the hues' light changes are its filter. */
  mono?: boolean;
};

// Oklab hues: red ≈ 29°, orange and skin ≈ 40–70°, yellow ≈ 110°, green
// ≈ 142°, cyan ≈ 195°, blue ≈ 264°, magenta ≈ 328°.
const LOOKS: Record<Exclude<Profile, 'standard'>, Look> = {
  // Bright, saturated color and a firmer curve.
  vivid: { contrast: 0.18, chroma: 1.2, muted: 0.15 },
  // Skin kept soft and natural: a gentle curve, reds and oranges calmer.
  portrait: {
    contrast: 0.06,
    chroma: 1.02,
    hues: [
      { at: 55, width: 35, chroma: -0.12, light: 0.015 },
      { at: 25, width: 20, chroma: -0.06 },
    ],
  },
  // Greener greens and bluer skies, a deeper curve.
  landscape: {
    contrast: 0.14,
    chroma: 1.06,
    hues: [
      { at: 140, width: 45, chroma: 0.22, turn: -4 },
      { at: 250, width: 50, chroma: 0.2, light: -0.025 },
      { at: 105, width: 25, chroma: 0.08 },
    ],
  },
  // Flat and true: a start for heavy editing.
  neutral: { contrast: -0.15, chroma: 0.9 },
  // Black and white with warm colors lighter and blues darker, as a red
  // filter on film, and a little more contrast.
  monochrome: {
    contrast: 0.1,
    chroma: 1,
    mono: true,
    hues: [
      { at: 45, width: 60, light: 0.06 },
      { at: 140, width: 45, light: 0.02 },
      { at: 260, width: 55, light: -0.06 },
    ],
  },
};

/** Where Oklab's middle gray (18 % light) is: the curve turns there. */
const PIVOT = 0.565;
/** The steepest a curve gets and stays rising. */
const MOST_CONTRAST = 0.45;
/** Chroma at which a color counts as fully colorful. */
const COLORFUL = 0.1;

/** 0 far from `at`, 1 on it, smoothly in between. */
function hueWeight(hue: number, at: number, width: number): number {
  const d = Math.abs(((((hue - at) % 360) + 540) % 360) - 180);
  return d >= width ? 0 : 0.5 * (1 + Math.cos((Math.PI * d) / width));
}

/**
 * A profile at `amount` (0–200) as the numbers its color function uses:
 * the curve's contrast, the chroma gain, the muted colors' boost, and each
 * hue's changes already scaled by the amount (`HueChange`, all fields
 * set); null when it changes nothing.
 */
export function profileLook(profile: Profile, amount: number) {
  if (profile === 'standard' || !(amount > 0)) return null;
  const look = LOOKS[profile];
  const t = Math.min(amount, 200) / 100;
  return {
    contrast: Math.max(
      -MOST_CONTRAST,
      Math.min(MOST_CONTRAST, look.contrast * t),
    ),
    chroma: look.mono
      ? Math.max(0, 1 - t)
      : Math.max(0, 1 + (look.chroma - 1) * t),
    muted: look.mono ? 0 : (look.muted ?? 0) * t,
    /** Black and white: the chroma gain is the same everywhere. */
    mono: look.mono === true,
    hues: (look.hues ?? []).map((change) => ({
      at: change.at,
      width: change.width,
      chroma: (change.chroma ?? 0) * t,
      light: (change.light ?? 0) * t,
      turn: (change.turn ?? 0) * t,
    })),
  };
}

/** Where Oklab's middle gray is, the colorfulness that counts as full: the profile shader's constants. */
export const PROFILE_CONSTANTS = { PIVOT, COLORFUL } as const;

/** The color function of a profile at `amount` (0–200), on linear sRGB. */
export function lookOf(profile: Profile, amount: number) {
  const look = profileLook(profile, amount);
  if (!look) return null;
  const lab = [0, 0, 0];
  const out = [0, 0, 0];
  return (r: number, g: number, b: number): number[] => {
    oklabOf(r, g, b, lab);
    let [L, A, B] = lab;
    const C = Math.hypot(A, B);
    let hue = (Math.atan2(B, A) * 180) / Math.PI;
    let gain = look.chroma * (1 + look.muted * Math.max(0, 1 - C / 0.25));
    const colorful = Math.min(1, C / COLORFUL);
    for (const change of look.hues) {
      const w = hueWeight(hue, change.at, change.width);
      if (!w) continue;
      if (!look.mono) gain *= Math.max(0, 1 + change.chroma * w);
      L += change.light * w * colorful;
      hue += change.turn * w;
    }
    L = Math.min(1, Math.max(0, L));
    L += 4 * look.contrast * L * (1 - L) * (L - PIVOT);
    const angle = (hue * Math.PI) / 180;
    linearOfOklab(
      L,
      C * gain * Math.cos(angle),
      C * gain * Math.sin(angle),
      out,
    );
    return out;
  };
}

/** A profile's color at `amount`, on sRGB bytes (0–255). Identity when standard. */
export function profileColor(
  profile: Profile,
  amount: number,
  [r, g, b]: readonly number[],
): [number, number, number] {
  const color = lookOf(profile, amount);
  if (!color) return [r, g, b];
  const [x, y, z] = color(
    LINEAR_OF_BYTE[r],
    LINEAR_OF_BYTE[g],
    LINEAR_OF_BYTE[b],
  );
  return [byteOfLinear(x), byteOfLinear(y), byteOfLinear(z)];
}

const tables = new Map<string, LutTable>();

/**
 * A profile at `amount` as a color table (`applyLut`); null when
 * it changes nothing. A slider drag re-renders often with the same one.
 */
export function profileTable(
  profile: Profile,
  amount: number,
): LutTable | null {
  const key = `${profile}:${amount}`;
  const known = tables.get(key);
  if (known) return known;
  const color = lookOf(profile, amount);
  if (!color) return null;
  // Floats, as the function gives them: nothing rounded to bytes here (the
  // user, 2026-10-23); the 8-bit engine rounds once, as it writes a pixel.
  const table = lutFromFunction((r, g, b) =>
    color(toLinear(r), toLinear(g), toLinear(b)).map(toSrgb),
  );
  if (tables.size >= 8) tables.delete(tables.keys().next().value ?? '');
  tables.set(key, table);
  return table;
}

/** Recolors RGBA bytes in place by a profile; false when it changes nothing. */
export function applyProfile(
  pixels: Uint8ClampedArray,
  profile: Profile,
  amount: number,
): boolean {
  const table = profileTable(profile, amount);
  if (!table) return false;
  applyLut(pixels, table);
  return true;
}
