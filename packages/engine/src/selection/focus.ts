import { boxBlur, boxMean } from '../core/pixels/box-blur';

/*
 * Photoshop's Select › Focus Area: what is sharp. Each pixel's detail is
 * the local energy of the picture's Laplacian, measured against the
 * sharpest part of this picture; `range` (0–100) says how sharp still
 * counts, and the result is smoothed into regions. Sizes are shares of
 * the short side, so a preview selects the same. Pure.
 */
export function focusArea(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  range: number,
): Uint8ClampedArray {
  const count = width * height;
  const luma = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    luma[p] =
      0.299 * pixels[p * 4] +
      0.587 * pixels[p * 4 + 1] +
      0.114 * pixels[p * 4 + 2];
  }
  const short = Math.min(width, height);
  // Fine detail at about a 1000-pixel picture's scale, whatever the size.
  const step = Math.max(1, Math.round(short / 1000));
  const energy = new Float32Array(count);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (dx: number, dy: number) =>
        luma[
          Math.min(height - 1, Math.max(0, y + dy * step)) * width +
            Math.min(width - 1, Math.max(0, x + dx * step))
        ];
      const laplace =
        4 * at(0, 0) - at(1, 0) - at(-1, 0) - at(0, 1) - at(0, -1);
      energy[y * width + x] = laplace * laplace;
    }
  }
  boxMean(energy, width, height, Math.max(1, Math.round(short * 0.015)), 1);
  // The sharpest part: the 98th percentile, from a sample.
  const sample: number[] = [];
  const stride = Math.max(1, Math.floor(count / 20000));
  for (let p = 0; p < count; p += stride) sample.push(energy[p]);
  sample.sort((a, b) => a - b);
  const top = sample[Math.floor(sample.length * 0.98)] || 1;
  // Range 0 keeps only the sharpest; 100 nearly everything with detail.
  const cut =
    top * 10 ** (-0.5 - (Math.max(0, Math.min(100, range)) / 100) * 3);
  const out = new Uint8ClampedArray(count);
  for (let p = 0; p < count; p++) {
    const ratio = Math.log10(Math.max(1e-6, energy[p] / cut));
    out[p] = Math.max(0, Math.min(255, (ratio + 0.25) * 2 * 255));
  }
  // Whole regions, not specks: blur, then a firm edge.
  boxBlur(out, width, height, short * 0.01, 1);
  for (let p = 0; p < count; p++) out[p] = (out[p] - 127.5) * 3 + 127.5;
  return out;
}
