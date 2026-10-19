// What will not print (Photoshop's Gamut Warning, by numbers): the share of
// the picture whose colors the press cannot make, and where it is. Pure.

import { type ColorSettings, GAMUT_LIMIT, gamutDistance } from '@photo/engine';

import type { Pixels } from './pixels';

export type GamutReading = {
  /** % of the pixels that show, out of gamut. */
  outside: number;
  /** Where they are, 0–1 of the picture; none when nothing is out. */
  box?: { x: number; y: number; width: number; height: number };
};

const round = (v: number) => Math.round(v * 1000) / 1000;

export function gamutOf(pixels: Pixels, color: ColorSettings): GamutReading {
  const { data, width, height } = pixels;
  let shown = 0;
  let out = 0;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      shown++;
      if (gamutDistance(color, data[i], data[i + 1], data[i + 2]) < GAMUT_LIMIT)
        continue;
      out++;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  const outside = shown ? Math.round((out / shown) * 1000) / 10 : 0;
  return out
    ? {
        outside,
        box: {
          x: round(left / width),
          y: round(top / height),
          width: round((right + 1 - left) / width),
          height: round((bottom + 1 - top) / height),
        },
      }
    : { outside };
}
