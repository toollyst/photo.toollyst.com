import type { TracePreset } from './settings';

/*
 * What a picture looks to be, for a trace nobody has said it of: flat art,
 * a drawing on paper, or a photograph. Pure.
 */

export type Pixels = {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
};

/** About as many pixels as this say it. */
const LOOKED_AT = 400_000;
/** A pixel is even with the one beside it when it differs by no more (levels). */
const EVEN = 6;
/** Bits a channel has of the colors that are counted. */
const BITS = 5;
/** Flat art: this much of it is the very color beside it, and this much of it has one of its `FEW` colors. */
const SAME = 0.62;
const FEW = 16;
const FLAT = 0.7;
/** A drawing: this much of it has next to no color (levels between its channels). */
const GRAY = 0.95;
const PALE = 32;
/** And this much of it is about as light as the lightest round it, the paper, which is itself light. */
const PAPER = 0.8;
const AS_LIGHT = 0.9;
const LIGHT = 140;
/** How far round, as a share of its longer side. */
const ROUND = 1 / 24;

export function kindOf({ data, width, height }: Pixels): TracePreset {
  const step = Math.max(1, Math.round(Math.sqrt((width * height) / LOOKED_AT)));
  const colors = new Map<number, number>();
  const [cut, side] = [
    8 - BITS,
    Math.max(8, Math.round(Math.max(width, height) * ROUND)),
  ];
  let count = 0;
  let same = 0;
  let gray = 0;
  let paper = 0;
  const lights: number[] = [];
  for (let top = 0; top < height; top += side) {
    for (let left = 0; left < width; left += side) {
      const here: number[] = [];
      for (let y = top; y < Math.min(height, top + side); y += step) {
        for (let x = left; x < Math.min(width, left + side); x += step) {
          const at = 4 * (y * width + x);
          const by = x < width - 1 ? at + 4 : at - 4;
          if (by < 0 || data[at + 3] < 128 || data[by + 3] < 128) continue;
          const [r, g, b] = [data[at], data[at + 1], data[at + 2]];
          count++;
          here.push(0.299 * r + 0.587 * g + 0.114 * b);
          if (Math.max(r, g, b) - Math.min(r, g, b) <= PALE) gray++;
          const off = Math.max(
            Math.abs(r - data[by]),
            Math.abs(g - data[by + 1]),
            Math.abs(b - data[by + 2]),
          );
          if (!off) same++;
          if (off > EVEN) continue;
          const key =
            ((r >> cut) << (2 * BITS)) | ((g >> cut) << BITS) | (b >> cut);
          colors.set(key, (colors.get(key) ?? 0) + 1);
        }
      }
      if (!here.length) continue;
      here.sort((a, b) => a - b);
      const light = here[Math.floor(here.length * 0.9)];
      lights.push(light);
      for (const each of here) if (each >= AS_LIGHT * light) paper++;
    }
  }
  if (!count) return 'logo';
  const most = [...colors.values()]
    .sort((a, b) => b - a)
    .slice(0, FEW)
    .reduce((sum, n) => sum + n, 0);
  if (same >= SAME * count && most >= FLAT * count) return 'logo';
  lights.sort((a, b) => a - b);
  return gray >= GRAY * count &&
    paper >= PAPER * count &&
    lights[lights.length >> 1] >= LIGHT
    ? 'sketch'
    : 'photo';
}
