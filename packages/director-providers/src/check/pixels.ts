// Measuring a small rendered picture (docs/desktop-strategy.md §1, C0 item
// 4): its main colors, its tones, and how well text of a color reads on a
// part of it. Pure functions over RGBA bytes, so they run anywhere.

import type { Rect } from '@photo/engine';

/** A picture's pixels: RGBA, row by row. */
export type Pixels = {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
};

const linear = (channel: number) => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

/** Relative luminance of an sRGB color, 0 (black) to 1 (white), as WCAG counts it. */
export const luminance = (r: number, g: number, b: number) =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** WCAG contrast ratio of two luminances: 1 (none) to 21 (black on white). */
export function contrastRatio(a: number, b: number): number {
  const [light, dark] = a > b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

/** A #rrggbb color as red, green and blue; null for anything else. */
export function rgbOf(color: unknown): [number, number, number] | null {
  if (typeof color !== 'string') return null;
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  return match
    ? [
        Number.parseInt(match[1], 16),
        Number.parseInt(match[2], 16),
        Number.parseInt(match[3], 16),
      ]
    : null;
}

const hex = (value: number) => Math.round(value).toString(16).padStart(2, '0');

const oneDecimal = (value: number) => Math.round(value * 10) / 10;

/**
 * The main colors of the visible pixels, most first, as "#rrggbb 62%": up
 * to `count` of them, each at least 2% of the picture. Near colors count as
 * one (16 levels a channel), shown as their average.
 */
export function palette(pixels: Pixels, count = 5): string[] {
  const { data } = pixels;
  const buckets = new Map<number, [number, number, number, number]>();
  let seen = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const key =
      ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const bucket = buckets.get(key) ?? [0, 0, 0, 0];
    bucket[0] += data[i];
    bucket[1] += data[i + 1];
    bucket[2] += data[i + 2];
    bucket[3] += 1;
    buckets.set(key, bucket);
    seen += 1;
  }
  if (!seen) return [];
  return [...buckets.values()]
    .sort((a, b) => b[3] - a[3])
    .filter(([, , , n]) => n / seen >= 0.02)
    .slice(0, count)
    .map(
      ([r, g, b, n]) =>
        `#${hex(r / n)}${hex(g / n)}${hex(b / n)} ${Math.round((n / seen) * 100)}%`,
    );
}

/** How light the picture is, in percents of the visible pixels. */
export type Tone = {
  /** Average brightness, 0 (black) to 100 (white). */
  mean: number;
  /** How far brightness spreads around it: low is flat, over 25 is punchy. */
  spread: number;
  /** Pixels nearly black, and nearly white (lost detail when large). */
  dark: number;
  bright: number;
  /** See-through pixels, when there are any. */
  clear?: number;
};

export function tone(pixels: Pixels): Tone {
  const { data } = pixels;
  let count = 0;
  let sum = 0;
  let squares = 0;
  let dark = 0;
  let bright = 0;
  let clear = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) {
      clear += 1;
      continue;
    }
    const y = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    count += 1;
    sum += y;
    squares += y * y;
    if (y < 16) dark += 1;
    if (y > 240) bright += 1;
  }
  const all = data.length / 4;
  if (!count) return { mean: 0, spread: 0, dark: 0, bright: 0, clear: 100 };
  const mean = sum / count;
  const spread = Math.sqrt(Math.max(0, squares / count - mean * mean));
  const percent = (n: number, of: number) => Math.round((n / of) * 100);
  return {
    mean: Math.round((mean / 255) * 100),
    spread: Math.round((spread / 255) * 100),
    dark: percent(dark, count),
    bright: percent(bright, count),
    ...(clear ? { clear: percent(clear, all) } : {}),
  };
}

/**
 * How text of `color` reads on the pixels in `rect` (0–1 of the picture):
 * the contrast ratio most of it gets (only a tenth is lower) and the
 * median. Null when no visible pixel is there.
 */
export function contrastUnder(
  pixels: Pixels,
  rect: Rect,
  color: [number, number, number],
): { low: number; median: number } | null {
  const { width, height, data } = pixels;
  const left = Math.max(0, Math.floor(rect.x * width));
  const top = Math.max(0, Math.floor(rect.y * height));
  const right = Math.min(width, Math.ceil((rect.x + rect.width) * width));
  const bottom = Math.min(height, Math.ceil((rect.y + rect.height) * height));
  const text = luminance(...color);
  const ratios: number[] = [];
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      ratios.push(
        contrastRatio(text, luminance(data[i], data[i + 1], data[i + 2])),
      );
    }
  }
  if (!ratios.length) return null;
  ratios.sort((a, b) => a - b);
  return {
    low: oneDecimal(ratios[Math.floor(ratios.length * 0.1)]),
    median: oneDecimal(ratios[Math.floor(ratios.length / 2)]),
  };
}
