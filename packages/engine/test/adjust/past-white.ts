/*
 * Colors past 0–1 for the tone and color layers' float math (each layer's
 * `gpu.ts` mirrors it): light brighter than white and colors past sRGB,
 * and what to measure on them (docs/high-bit-pipeline.md G2, RT-138).
 */

export type Rgb = [number, number, number];

/** Colors from below black to four times white, seeded so a failure repeats. */
function colorsPast(count: number): Rgb[] {
  let seed = 7;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const colors: Rgb[] = [];
  for (let i = 0; i < count; i++) {
    colors.push([next() * 4.5 - 0.5, next() * 4.5 - 0.5, next() * 4.5 - 0.5]);
  }
  // Some on HSL's ends exactly (most + least is 2, or 0), and a bright gray.
  colors.push([1.5, 0.5, 0.9], [3, -1, 0.2], [0.4, -0.4, 0.1], [2, 2, 2]);
  return colors;
}

export const COLORS = colorsPast(4000);

export const finite = (color: readonly number[]) =>
  color.every(Number.isFinite);

/** Hue as a share of the wheel (hexagonal, as HSL's), and chroma (most − least). */
export function hueOf([r, g, b]: readonly number[]) {
  const most = Math.max(r, g, b);
  const least = Math.min(r, g, b);
  const d = most - least;
  if (d === 0) return { h: 0, d };
  let h: number;
  if (most === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (most === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h / 6, d };
}

/** Whether `out`'s hue is nearer the complement of `from`'s than `from`'s own. */
export function flipped(from: readonly number[], out: readonly number[]) {
  const a = hueOf(from);
  const b = hueOf(out);
  if (a.d < 0.05 || b.d < 0.05) return false;
  const apart = Math.abs(a.h - b.h) % 1;
  return Math.min(apart, 1 - apart) > 0.25;
}

/** How much a channel past white came down, the most over the three. */
export const darkened = (from: readonly number[], out: readonly number[]) =>
  Math.max(0, ...from.map((v, c) => (v > 1 ? v - out[c] : 0)));
