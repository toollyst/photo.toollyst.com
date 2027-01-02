import {
  blendColors,
  dissolveShare,
  type Rgb,
  SEPARABLE_BLENDS,
} from './blend-modes';

/*
 * Photoshop's blend modes that the canvas doesn't have, on straight RGBA
 * bytes: what the 8-bit engine blends by them with. The formulas are
 * `blend-modes.ts`'s, held to 0–1 as at 8 bits, put over what is below as
 * the canvas does its own (source-over compositing). A mode that works
 * channel by channel is a table of its 256 × 256 mixes. Pure.
 */

const tables = new Map<string, Uint8Array>();

/** Each mix of a level below (the high byte) and one over it, as levels; null for a mode that reads all three channels. */
function tableOf(mode: string): Uint8Array | null {
  const known = tables.get(mode);
  if (known) return known;
  const mix = SEPARABLE_BLENDS[mode as keyof typeof SEPARABLE_BLENDS];
  if (!mix) return null;
  const table = new Uint8Array(65536);
  for (let b = 0; b < 256; b++) {
    for (let s = 0; s < 256; s++) {
      const value = mix(b / 255, s / 255);
      table[(b << 8) | s] = Math.round(Math.min(1, Math.max(0, value)) * 255);
    }
  }
  tables.set(mode, table);
  return table;
}

/** What a Dissolve layer's pattern is drawn by (`dissolveShare`): where the first pixel is, and its own seed. */
export type DissolveAt = { y: number; perPixel: number; seed: number };

/**
 * `over` blended onto `below` by `mode` at `opacity` (0–1), in place: both
 * the same pixels across, `width` a row.
 */
export function blendPixels(
  below: Uint8ClampedArray,
  over: Uint8ClampedArray,
  width: number,
  mode: string,
  opacity: number,
  dissolve: DissolveAt = { y: 0, perPixel: 1, seed: 0 },
) {
  const table = tableOf(mode);
  if (mode === 'dissolve') {
    for (let i = 0; i < below.length; i += 4) {
      const cover = (over[i + 3] / 255) * opacity;
      if (!cover) continue;
      const p = i >> 2;
      const x = p % width;
      const y = dissolve.y + (p - x) / width;
      const { perPixel, seed } = dissolve;
      const share = cover >= 1 ? 1 : dissolveShare(x, y, perPixel, seed, cover);
      if (share) put(below, i, share, over, over[i], over[i + 1], over[i + 2]);
    }
    return;
  }
  if (mode === 'darker-color' || mode === 'lighter-color') {
    // The color whole that is less bright, or more.
    const wanted = mode === 'darker-color' ? -1 : 1;
    for (let i = 0; i < below.length; i += 4) {
      if (!over[i + 3]) continue;
      // In whole hundredths, so that a tie is one.
      const more =
        30 * (over[i] - below[i]) +
        59 * (over[i + 1] - below[i + 1]) +
        11 * (over[i + 2] - below[i + 2]);
      const from = more * wanted > 0 ? over : below;
      const as = (over[i + 3] / 255) * opacity;
      put(below, i, as, over, from[i], from[i + 1], from[i + 2]);
    }
    return;
  }
  if (!table) {
    for (let i = 0; i < below.length; i += 4) {
      if (!over[i + 3]) continue;
      const [r, g, b] = blendColors(
        mode,
        rgbAt(below, i),
        rgbAt(over, i),
        true,
      );
      const as = (over[i + 3] / 255) * opacity;
      put(below, i, as, over, r * 255, g * 255, b * 255);
    }
    return;
  }
  // How much of 65536 each level of alpha covers.
  const covers = Int32Array.from({ length: 256 }, (_, a) =>
    Math.round((a / 255) * opacity * 65536),
  );
  for (let i = 0; i < below.length; i += 4) {
    const a = over[i + 3];
    if (!a) continue;
    const r = table[(below[i] << 8) | over[i]];
    const g = table[(below[i + 1] << 8) | over[i + 1]];
    const b = table[(below[i + 2] << 8) | over[i + 2]];
    if (below[i + 3] === 255) {
      // Onto what is whole, as most of a photo is: only the mix, by how much it covers.
      const k = covers[a];
      const r0 = below[i];
      const g0 = below[i + 1];
      const b0 = below[i + 2];
      below[i] = r0 + (((r - r0) * k + 32768) >> 16);
      below[i + 1] = g0 + (((g - g0) * k + 32768) >> 16);
      below[i + 2] = b0 + (((b - b0) * k + 32768) >> 16);
    } else put(below, i, (a / 255) * opacity, over, r, g, b);
  }
}

const rgbAt = (from: Uint8ClampedArray, i: number): Rgb => [
  from[i] / 255,
  from[i + 1] / 255,
  from[i + 2] / 255,
];

/** Pixel `i` of `over`, covering `as` (0–1) and mixed to `r`, `g`, `b` where there is something under it, put over `below`. */
function put(
  below: Uint8ClampedArray,
  i: number,
  as: number,
  over: Uint8ClampedArray,
  r: number,
  g: number,
  b: number,
) {
  const ab = below[i + 3] / 255;
  const ao = as + ab * (1 - as);
  if (ao <= 0) return;
  const keep = ((1 - as) * ab) / ao;
  const alone = (as * (1 - ab)) / ao;
  const both = (as * ab) / ao;
  below[i] = below[i] * keep + over[i] * alone + r * both;
  below[i + 1] = below[i + 1] * keep + over[i + 1] * alone + g * both;
  below[i + 2] = below[i + 2] * keep + over[i + 2] * alone + b * both;
  below[i + 3] = ao * 255;
}
