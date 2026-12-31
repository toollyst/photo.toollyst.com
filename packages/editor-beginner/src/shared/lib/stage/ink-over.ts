import { labOf } from '@photo/engine';

import { meanAt } from '../mean-color';

/** Lighter than this (L*), black letters read better on it than white ones. */
const LIGHT = 62;
const ACROSS = 8;
const DOWN = 3;

/** Black or white, whichever reads on what a picture shows in a box (0–1). */
export function inkOver(
  picture: ImageBitmap,
  box: { x: number; y: number; width: number; height: number },
): string {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < ACROSS * DOWN; i++) {
    const x = box.x + (box.width * ((i % ACROSS) + 0.5)) / ACROSS;
    const y = box.y + (box.height * (Math.floor(i / ACROSS) + 0.5)) / DOWN;
    if (x < 0 || y < 0 || x > 1 || y > 1) continue;
    const rgb = meanAt(picture, { x, y });
    if (!rgb) continue;
    sum += labOf(...rgb)[0];
    count += 1;
  }
  return count && sum / count > LIGHT ? '#000000' : '#ffffff';
}
