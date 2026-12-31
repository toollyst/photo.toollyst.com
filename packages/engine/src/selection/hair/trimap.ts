import type { Size } from '../../core/types';
import { nearest } from '../edging/nearest';

/*
 * Which of a selection's pixels a model that tells hair is asked about: a
 * band round its edge, and what a brush says. The rest is as it is: the
 * model is shown it as surely in or surely out (a trimap).
 */

/** What is surely out, asked about, and surely in. */
export const OUT = 0;
export const UNSURE = 128;
export const IN = 255;

/** Of the band, the share that is outside the edge is all of it; inside, hair hides less. */
const INSIDE = 0.6;

/** Cells along the picture's own edge that say what those in from them do: a model's answer fades out there, where nothing ends. */
const RIM = 2;

/**
 * The trimap of a mask, a byte a cell: `reach` cells outside its edge are
 * asked about, and fewer inside; `asked`: cells that are too, wherever they
 * lie (not 0).
 */
export function trimapOf(
  mask: Uint8Array | Uint8ClampedArray,
  { width, height }: Size,
  reach: number,
  asked?: Uint8Array,
): Uint8Array {
  const isIn = new Uint8Array(mask.length);
  const isOut = new Uint8Array(mask.length);
  const within = (at: number, length: number) =>
    Math.max(Math.min(RIM, length - 1), Math.min(length - 1 - RIM, at));
  for (let y = 0, p = 0; y < height; y++) {
    const row = within(y, height) * width;
    for (let x = 0; x < width; x++, p++) {
      if (mask[row + within(x, width)] >= 128) isIn[p] = 1;
      else isOut[p] = 1;
    }
  }
  const far = Math.ceil(reach) + 1;
  const none = far * far * 4;
  const toIn = nearest(isIn, width, height, far, none);
  const toOut = nearest(isOut, width, height, far, none);
  const outside = reach * reach;
  const inside = outside * INSIDE * INSIDE;
  const out = new Uint8Array(mask.length);
  for (let p = 0; p < out.length; p++) {
    if (asked?.[p]) out[p] = UNSURE;
    else if (isIn[p]) out[p] = toOut[p] > inside ? IN : UNSURE;
    else out[p] = toIn[p] > outside ? OUT : UNSURE;
  }
  return out;
}

/** What a model may be off by where it says all or nothing. */
const SURE = 10;

/**
 * The trimap a closer look goes by, from what the one before said (`alpha`)
 * and what that was asked (`trimap`): only where it wasn't sure, and
 * `round` cells about it.
 */
export function narrowed(
  alpha: Uint8Array,
  trimap: Uint8Array,
  { width, height }: Size,
  round: number,
): Uint8Array {
  const marks = new Uint8Array(alpha.length);
  for (let p = 0; p < alpha.length; p++) {
    marks[p] = Number(
      trimap[p] === UNSURE && alpha[p] >= SURE && alpha[p] <= 255 - SURE,
    );
  }
  const near = nearest(marks, width, height, round, round * round + 1);
  const out = new Uint8Array(alpha.length);
  for (let p = 0; p < out.length; p++) {
    out[p] =
      trimap[p] !== UNSURE
        ? trimap[p]
        : near[p] <= round * round
          ? UNSURE
          : alpha[p] >= 128
            ? IN
            : OUT;
  }
  return out;
}
