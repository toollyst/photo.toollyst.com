/*
 * Photoshop's tone adjustments that map each pixel through one table:
 * posterize (a few levels per channel), threshold (black or white by
 * brightness) and gradient map (brightness → a gradient's color). Pure
 * functions on RGBA bytes, in place; alpha is left alone.
 */

/** Brightness as Photoshop's gray reads it (Rec. 601), 0–255. */
export const gray601 = (r: number, g: number, b: number) =>
  0.299 * r + 0.587 * g + 0.114 * b;

/** Each channel in `levels` (2–255) even steps from black to white. */
export function posterize(data: Uint8ClampedArray, levels: number): void {
  const n = Math.max(2, Math.min(255, Math.round(levels)));
  const table = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    table[v] = Math.round((Math.round((v * (n - 1)) / 255) * 255) / (n - 1));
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
