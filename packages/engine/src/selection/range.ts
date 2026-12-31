import type { RangePreset } from '../core/area/area';
import { LINEAR_OF_BYTE, oklabOf } from '../core/color/color-space';

/*
 * Photoshop's Select › Color Range (and Lightroom's color and luminance
 * range masks): a soft selection, each pixel as selected as its color is
 * near the sampled ones, or by a family of colors, a band of tones, or
 * skin. Pure, from RGBA bytes to one alpha byte a pixel.
 */

export type RangeSettings = {
  select: RangePreset;
  /** Sampled: the colors to select, `#rrggbb`. */
  colors: readonly string[];
  /** 0–200: how far from a sampled color still selects, fading out. */
  fuzziness: number;
  /** Luminance: the band of tones, 0–100, fully selected between. */
  low: number;
  high: number;
};

const HUES: Partial<Record<RangePreset, number>> = {
  reds: 0,
  yellows: 60,
  greens: 120,
  cyans: 180,
  blues: 240,
  magentas: 300,
};

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Hue in degrees and chroma (0–1) of a byte color, HSV-style. */
function hueOf(r: number, g: number, b: number): [number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return [0, 0];
  let hue =
    max === r
      ? ((g - b) / d) * 60
      : max === g
        ? ((b - r) / d + 2) * 60
        : ((r - g) / d + 4) * 60;
  if (hue < 0) hue += 360;
  return [hue, d / 255];
}

/** How selected (0–1) one color is. */
function rangeOf(
  settings: RangeSettings,
): (r: number, g: number, b: number) => number {
  const fuzz = Math.max(0, Math.min(200, settings.fuzziness)) / 200;
  const { select } = settings;
  if (select === 'sampled') {
    const lab = [0, 0, 0];
    const samples = settings.colors.map((hex) => {
      const value = Number.parseInt(hex.slice(1, 7), 16) || 0;
      oklabOf(
        LINEAR_OF_BYTE[value >> 16],
        LINEAR_OF_BYTE[(value >> 8) & 255],
        LINEAR_OF_BYTE[value & 255],
        lab,
      );
      return [...lab];
    });
    // Fully selected near a sample, fading out by the fuzziness.
    const full = 0.01 + fuzz * 0.04;
    const reach = full + 0.02 + fuzz * 0.25;
    return (r, g, b) => {
      oklabOf(LINEAR_OF_BYTE[r], LINEAR_OF_BYTE[g], LINEAR_OF_BYTE[b], lab);
      let best = 0;
      for (const [L, A, B] of samples) {
        const d = Math.hypot(lab[0] - L, lab[1] - A, lab[2] - B);
        best = Math.max(best, 1 - smoothstep(full, reach, d));
      }
      return best;
    };
  }
  const hue = HUES[select];
  if (hue !== undefined) {
    // The family's own hue, fading out over the next family's; strong
    // colors more than faint ones.
    return (r, g, b) => {
      const [h, chroma] = hueOf(r, g, b);
      const off = Math.abs(((h - hue + 540) % 360) - 180);
      return (1 - smoothstep(20, 50, off)) * smoothstep(0.04, 0.25, chroma);
    };
  }
  const lumaOf = (r: number, g: number, b: number) =>
    (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const soft = 0.05 + fuzz * 0.2;
  switch (select) {
    case 'highlights':
      return (r, g, b) => smoothstep(0.7 - soft, 0.7, lumaOf(r, g, b));
    case 'shadows':
      return (r, g, b) => 1 - smoothstep(0.3, 0.3 + soft, lumaOf(r, g, b));
    case 'midtones':
      return (r, g, b) => {
        const l = lumaOf(r, g, b);
        return (
          smoothstep(0.25 - soft, 0.25, l) *
          (1 - smoothstep(0.75, 0.75 + soft, l))
        );
      };
    case 'luminance': {
      const low = Math.min(settings.low, settings.high) / 100;
      const high = Math.max(settings.low, settings.high) / 100;
      return (r, g, b) => {
        const l = lumaOf(r, g, b);
        return (
          smoothstep(low - soft, low, l) *
          (1 - smoothstep(high, high + soft, l))
        );
      };
    }
    default:
      // Skin, in YCbCr: the box skin of every shade falls in, edges soft.
      return (r, g, b) => {
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        const edge = 4 + fuzz * 12;
        const inBox = (v: number, from: number, to: number) =>
          smoothstep(from - edge, from, v) * (1 - smoothstep(to, to + edge, v));
        return inBox(cb, 80, 125) * inBox(cr, 135, 170) * smoothstep(30, 60, y);
      };
  }
}

/** The selection: one byte a pixel, 255 fully selected. */
export function colorRange(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  settings: RangeSettings,
): Uint8ClampedArray {
  const of = rangeOf(settings);
  const out = new Uint8ClampedArray(width * height);
  // Many pixels share a color: remember each one's answer.
  const memo = new Map<number, number>();
  for (let p = 0; p < out.length; p++) {
    const i = p * 4;
    if (pixels[i + 3] === 0) continue;
    const key = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2];
    let v = memo.get(key);
    if (v === undefined) {
      v = Math.round(of(pixels[i], pixels[i + 1], pixels[i + 2]) * 255);
      if (memo.size < 1 << 18) memo.set(key, v);
    }
    out[p] = v;
  }
  return out;
}
