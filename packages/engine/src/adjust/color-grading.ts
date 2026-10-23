/*
 * Lightroom's Color Grading: a color (hue and saturation) and a brightness
 * change for the shadows, the midtones and the highlights, and one for the
 * whole picture. Blending sets how much the three ranges overlap, balance
 * moves where shadows end and highlights begin. A tint never changes a
 * pixel's brightness; only luminance does. Pure, on RGBA bytes in place.
 */

/** Hue 0–360, saturation 0–100, luminance −100–100. */
export type Grade = { hue: number; saturation: number; luminance: number };

export type ColorGrading = {
  shadows: Grade;
  midtones: Grade;
  highlights: Grade;
  global: Grade;
  /** 0–100: how far the ranges reach into each other. */
  blending: number;
  /** −100–100: toward more highlights (+) or more shadows (−). */
  balance: number;
};

const LUMA = [0.2126, 0.7152, 0.0722] as const;
/** How far a full tint moves a channel, and a full luminance change. */
const TINT_REACH = 0.25;
const LIGHT_REACH = 0.3;

/** A hue at full saturation as offsets from its own brightness. */
export function tintOffsets(hue: number): [number, number, number] {
  const h = (((hue % 360) + 360) % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  const rgb: [number, number, number] =
    h < 1
      ? [1, x, 0]
      : h < 2
        ? [x, 1, 0]
        : h < 3
          ? [0, 1, x]
          : h < 4
            ? [0, x, 1]
            : h < 5
              ? [x, 0, 1]
              : [1, 0, x];
  const y = LUMA[0] * rgb[0] + LUMA[1] * rgb[1] + LUMA[2] * rgb[2];
  return [rgb[0] - y, rgb[1] - y, rgb[2] - y];
}

/**
 * Where the middle of the tones is (`middle`, 0–1) and how narrow the
 * ranges are (`e`, the power of their ramps), from blending and balance.
 */
export function gradeShape(blending: number, balance: number) {
  return {
    // Balance moves the middle of the tones; the rest is measured from it.
    middle: 0.5 - (Math.max(-100, Math.min(100, balance)) / 100) * 0.35,
    // Narrow ranges at 0 blending, wide and overlapping at 100.
    e: 1 + 3 * (1 - Math.max(0, Math.min(100, blending)) / 100),
  };
}

/** How much a pixel of brightness `l` (0–1) is in each range. */
export function gradeWeights(
  l: number,
  blending: number,
  balance: number,
): { shadows: number; midtones: number; highlights: number } {
  const { middle, e } = gradeShape(blending, balance);
  const t =
    l < middle ? (0.5 * l) / middle : 0.5 + (0.5 * (l - middle)) / (1 - middle);
  return {
    shadows: (1 - t) ** e,
    midtones: (4 * t * (1 - t)) ** (e / 2),
    highlights: t ** e,
  };
}

const isPlain = (grade: Grade) => !grade.saturation && !grade.luminance;

export const isNeutralGrading = (grading: ColorGrading) =>
  isPlain(grading.shadows) &&
  isPlain(grading.midtones) &&
  isPlain(grading.highlights) &&
  isPlain(grading.global);

/**
 * Shadows, midtones, highlights and global: each one's tint (offsets per
 * channel) and brightness change, as shares of white.
 */
export function gradeRanges(grading: ColorGrading) {
  return [
    grading.shadows,
    grading.midtones,
    grading.highlights,
    grading.global,
  ].map((grade) => ({
    tint: tintOffsets(grade.hue).map(
      (v) => v * (grade.saturation / 100) * TINT_REACH,
    ),
    light: (grade.luminance / 100) * LIGHT_REACH,
  }));
}

export function colorGrading(
  data: Uint8ClampedArray,
  grading: ColorGrading,
): void {
  if (isNeutralGrading(grading)) return;
  const ranges = gradeRanges(grading).map(({ tint, light }) => ({
    tint: tint.map((v) => v * 255),
    light: light * 255,
  }));
  for (let i = 0; i < data.length; i += 4) {
    const l =
      (LUMA[0] * data[i] + LUMA[1] * data[i + 1] + LUMA[2] * data[i + 2]) / 255;
    const w = gradeWeights(l, grading.blending, grading.balance);
    const weights = [w.shadows, w.midtones, w.highlights, 1];
    // Tints fade out at black and white, as they do in Lightroom.
    const room = Math.min(1, 4 * l * (1 - l) + 0.2);
    for (let c = 0; c < 3; c++) {
      let v = data[i + c];
      for (let r = 0; r < 4; r++) {
        if (!weights[r]) continue;
        v += (ranges[r].tint[c] * room + ranges[r].light) * weights[r];
      }
      data[i + c] = v;
    }
  }
}
