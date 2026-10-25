// Measuring a small rendered picture (docs/desktop-strategy.md §1, C0 item
// 4): its main colors, its tones, and how well text of a color reads on a
// part of it. Pure functions over RGBA bytes, so they run anywhere.

import { palette as mainColors, type Pixels, type Rect } from '@photo/engine';

export type { Pixels };

/**
 * Pixels as measured: their bytes, and, when the engine gives them, their
 * levels as floats (RGBA, 0–255 and past it: above 255 brighter than
 * white, below 0 outside sRGB), which the bytes cut.
 */
export type MeasuredPixels = Pixels & { levels?: Float32Array };

/** Levels past white by more than a rounding: a channel above 255. */
const PAST_WHITE = 255.5;

/** Percent of the shown pixels (alpha over half) with a channel brighter than white; 0 without levels. */
export function pastWhiteOf(pixels: MeasuredPixels): number {
  const { levels } = pixels;
  if (!levels) return 0;
  let shown = 0;
  let past = 0;
  for (let i = 0; i < levels.length; i += 4) {
    if (levels[i + 3] < 127.5) continue;
    shown++;
    if (
      levels[i] > PAST_WHITE ||
      levels[i + 1] > PAST_WHITE ||
      levels[i + 2] > PAST_WHITE
    ) {
      past++;
    }
  }
  return shown ? (past / shown) * 100 : 0;
}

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

const oneDecimal = (value: number) => Math.round(value * 10) / 10;

/**
 * The main colors of the visible pixels, most first, as "#rrggbb 62%": the
 * engine's `palette`, said in a few characters for an agent.
 */
export const palette = (pixels: Pixels, count = 5): string[] =>
  mainColors(pixels, count).map(
    ({ color, share }) => `${color} ${Math.round(share * 100)}%`,
  );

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
  /** Pixels brighter than white (a channel past it, which a file of 8 or 16 bits cuts), when there are any. */
  pastWhite?: number;
};

export function tone(pixels: MeasuredPixels): Tone {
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
    ...pastWhite(pixels),
  };
}

/** `pastWhite` in percent (a tenth at least), when any pixel is past white. */
export function pastWhite(pixels: MeasuredPixels): { pastWhite?: number } {
  const past = pastWhiteOf(pixels);
  return past > 0
    ? { pastWhite: Math.max(0.1, Math.round(past * 10) / 10) }
    : {};
}

/** Whether a point is inside a polygon (even-odd). */
function insidePolygon(
  polygon: readonly [number, number][],
  x: number,
  y: number,
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * How text of `color` reads on the pixels in `rect` (0–1 of the picture),
 * only those inside one of `within` (its turned outline, or its letters'
 * on a path, 0–1) when given: the contrast ratio most of it gets (only a
 * tenth is lower) and the median. Null when no visible pixel is there.
 */
export function contrastUnder(
  pixels: Pixels,
  rect: Rect,
  color: [number, number, number],
  within?: readonly (readonly [number, number][])[],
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
      if (
        within &&
        !within.some((polygon) =>
          insidePolygon(polygon, (x + 0.5) / width, (y + 0.5) / height),
        )
      ) {
        continue;
      }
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

/** Cells across the shorter side, when looking for the lightest even part. */
const CELLS = 16;
/** Brightness (0–255) an even part must reach to count as white or light grey. */
const LIGHT = 150;
/** How much brightness may vary in a part that counts as even (0–255). */
const EVEN = 10;
/** A byte this high on every channel is blown out: it has no color to read. */
const BLOWN = 250;

const hex = (value: number) => Math.round(value).toString(16).padStart(2, '0');
const threeDecimals = (value: number) => Math.round(value * 1000) / 1000;

/**
 * The lightest even part of the picture that is not blown out: where a
 * white background, a wall or paper is, as a box (0–1) to white balance
 * from, and its color (its cast). Null when no part is light and even.
 */
export function lightestPart(
  pixels: Pixels,
): { area: Rect; color: string } | null {
  const { width, height, data } = pixels;
  const size = Math.max(2, Math.floor(Math.min(width, height) / CELLS));
  let best: { area: Rect; color: string; light: number } | null = null;
  for (let top = 0; top + size <= height; top += size) {
    for (let left = 0; left + size <= width; left += size) {
      let count = 0;
      let blown = 0;
      let sum = 0;
      let squares = 0;
      const rgb = [0, 0, 0];
      for (let y = top; y < top + size; y++) {
        for (let x = left; x < left + size; x++) {
          const i = (y * width + x) * 4;
          if (data[i + 3] < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          sum += light;
          squares += light * light;
          count++;
          if (r >= BLOWN && g >= BLOWN && b >= BLOWN) {
            blown++;
            continue;
          }
          rgb[0] += r;
          rgb[1] += g;
          rgb[2] += b;
        }
      }
      // Wholly visible, and mostly not blown out.
      if (count < size * size || blown * 2 > count) continue;
      const light = sum / count;
      const spread = Math.sqrt(Math.max(0, squares / count - light * light));
      if (light < LIGHT || spread > EVEN || (best && light <= best.light)) {
        continue;
      }
      const kept = count - blown;
      best = {
        light,
        area: {
          x: threeDecimals(left / width),
          y: threeDecimals(top / height),
          width: threeDecimals(size / width),
          height: threeDecimals(size / height),
        },
        color: `#${rgb.map((c) => hex(c / kept)).join('')}`,
      };
    }
  }
  return best && { area: best.area, color: best.color };
}
