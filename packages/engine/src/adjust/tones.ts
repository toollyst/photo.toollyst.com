/*
 * Photoshop's tone adjustments that map each pixel through one table:
 * posterize (a few levels per channel), threshold (black or white by
 * brightness), equalize (every level used as evenly as the picture allows)
 * and gradient map (brightness → a gradient's color). Pure
 * functions on RGBA bytes, in place; alpha is left alone.
 */

/** Brightness as Photoshop's gray reads it (Rec. 601), 0–255. */
export const gray601 = (r: number, g: number, b: number) =>
  0.299 * r + 0.587 * g + 0.114 * b;

/** How many levels Posterize leaves of 2–255. */
export const posterLevels = (levels: number) =>
  Math.max(2, Math.min(255, Math.round(levels)));

/**
 * Photoshop's Posterize: each channel's tones in `levels` (2–255) parts of
 * as many tones each, drawn as even steps from black to white.
 */
export function posterize(data: Uint8ClampedArray, levels: number): void {
  const n = posterLevels(levels);
  const table = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    table[v] = Math.round((Math.floor((v * n) / 256) * 255) / (n - 1));
  }
  for (let i = 0; i < data.length; i += 4) {
    data[i] = table[data[i]];
    data[i + 1] = table[data[i + 1]];
    data[i + 2] = table[data[i + 2]];
  }
}

/** White where the brightness is `level` (1–255) or more, black elsewhere. */
export function threshold(data: Uint8ClampedArray, level: number): void {
  for (let i = 0; i < data.length; i += 4) {
    const v = gray601(data[i], data[i + 1], data[i + 2]) >= level ? 255 : 0;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }
}

/**
 * Photoshop's Equalize: one table for all three channels from their
 * histogram together (pixels that are fully transparent left out), so the
 * darkest level present goes to black, the brightest to white and those
 * between spread as evenly as the picture's own levels allow; mixed with
 * the picture by `amount` (0–1). `counts` holds how many times each level
 * (0–255) appears, over the three channels. What each level becomes,
 * unrounded (0–255); null when it changes nothing.
 */
export function equalizeLevels(
  counts: ArrayLike<number>,
  amount: number,
): Float64Array | null {
  if (amount <= 0) return null;
  let total = 0;
  for (let v = 0; v < 256; v++) total += counts[v];
  let low = 0;
  while (low < 255 && counts[low] === 0) low++;
  const below = counts[low];
  if (total <= below) return null;
  const levels = new Float64Array(256);
  let running = 0;
  for (let v = 0; v < 256; v++) {
    running += counts[v];
    const even = Math.max(0, ((running - below) / (total - below)) * 255);
    levels[v] = v + (even - v) * amount;
  }
  return levels;
}

/**
 * What a value in floats (0–1, and past it) becomes under `levels`
 * (`equalizeLevels`), read between levels, as the GPU reads them
 * (`layers/equalize/gpu.ts`). Past white and below black it goes straight
 * on from the table's end, keeping its distance from it: the table's last
 * step is one level's count (light past white is counted as white), flat
 * where no level reaches it and steep where much light is past white, so
 * carried on it would flatten that light or blow it up. The ends stay put
 * (black is 0 and white 1 at any amount), so the light past them keeps
 * its value, in order and rising.
 */
export function equalizedOf(levels: ArrayLike<number>, v: number): number {
  if (v > 1) return levels[255] / 255 + (v - 1);
  if (v < 0) return levels[0] / 255 + v;
  const at = v * 255;
  const i = Math.min(254, Math.max(0, Math.floor(at)));
  return (levels[i] + (levels[i + 1] - levels[i]) * (at - i)) / 255;
}

/** Equalize (`equalizeLevels`) on RGBA bytes, in place. */
export function equalize(data: Uint8ClampedArray, amount: number): void {
  if (amount <= 0) return;
  const counts = new Float64Array(256);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    counts[data[i]]++;
    counts[data[i + 1]]++;
    counts[data[i + 2]]++;
  }
  const levels = equalizeLevels(counts, amount);
  if (!levels) return;
  // Uint8ClampedArray rounds to the nearest level.
  const table = Uint8ClampedArray.from(levels);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = table[data[i]];
    data[i + 1] = table[data[i + 1]];
    data[i + 2] = table[data[i + 2]];
  }
}

/**
 * Each pixel's brightness looked up in `colors`, 256 RGB triples from the
 * darkest (0) to the brightest (255), mixed with the pixel by `amount`
 * (0–1).
 */
export function gradientMap(
  data: Uint8ClampedArray,
  colors: Uint8ClampedArray,
  amount = 1,
): void {
  const k = Math.max(0, Math.min(1, amount));
  for (let i = 0; i < data.length; i += 4) {
    const at = Math.round(gray601(data[i], data[i + 1], data[i + 2])) * 3;
    for (let c = 0; c < 3; c++) {
      data[i + c] = data[i + c] + (colors[at + c] - data[i + c]) * k;
    }
  }
}
