import { type LutTable, lutFromFunction, sampleLut } from './lut';

/*
 * A table of what was done to colors, from a picture of them: every third
 * level of each channel, which 8 bits hold exactly, drawn over by whatever
 * changes colors (`colorPicture`), then the table of fewer points that says
 * it best (`fitLut`). A table read off at its own points alone goes wrong
 * between them where a color runs into black or white: fitted, those
 * points go as far past 0–1 as it takes. Pure; the LUT worker fits.
 */

/** Points a side of the picture: a level in three, 0–255. */
const SIDE = 86;
const LEVELS = 255 / (SIDE - 1);
/** More of them make it no better that the eye could tell. */
const ROUNDS = 8;
/** How far past 0–1 a point may go: other apps read such tables, within reason. */
const PAST = 0.15;

/** The colors as a picture's pixels, red fastest, then green, then blue. */
export function colorPicture(): {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
} {
  const data = new Uint8ClampedArray(SIDE ** 3 * 4);
  for (let i = 0; i < SIDE ** 3; i++) {
    data[i * 4] = (i % SIDE) * LEVELS;
    data[i * 4 + 1] = (Math.floor(i / SIDE) % SIDE) * LEVELS;
    data[i * 4 + 2] = Math.floor(i / (SIDE * SIDE)) * LEVELS;
    data[i * 4 + 3] = 255;
  }
  return { width: SIDE * SIDE, height: SIDE, data };
}

/** The table of `size` points a side that gives `colorPicture`'s colors what they became (`pixels`, RGBA). */
export function fitLut(pixels: ArrayLike<number>, size: number): LutTable {
  const wanted = new Float32Array(SIDE ** 3 * 3);
  for (let i = 0; i < SIDE ** 3; i++) {
    for (let c = 0; c < 3; c++) wanted[i * 3 + c] = pixels[i * 4 + c] / 255;
  }
  const fine: LutTable = {
    dimensions: 3,
    size: SIDE,
    data: wanted,
    min: [0, 0, 0],
    max: [1, 1, 1],
  };
  const table = lutFromFunction((r, g, b) => sampleLut(fine, r, g, b), size);
  const { data } = table;
  // Where each level of an axis falls on the table's: the same on all three.
  const below = new Int32Array(SIDE);
  const share = new Float32Array(SIDE);
  for (let i = 0; i < SIDE; i++) {
    const at = (i / (SIDE - 1)) * (size - 1);
    below[i] = Math.min(size - 2, Math.floor(at));
    share[i] = at - below[i];
  }
  const steps = [0, 1].flatMap((b) =>
    [0, 1].flatMap((g) =>
      [0, 1].map((r) => (b * size * size + g * size + r) * 3),
    ),
  );
  const weights = new Float32Array(8);
  const off = new Float32Array(data.length);
  const total = new Float32Array(data.length / 3);
  for (let round = 0; round < ROUNDS; round++) {
    off.fill(0);
    total.fill(0);
    let sample = 0;
    for (let b = 0; b < SIDE; b++) {
      for (let g = 0; g < SIDE; g++) {
        for (let r = 0; r < SIDE; r++, sample += 3) {
          const corner =
            (below[b] * size * size + below[g] * size + below[r]) * 3;
          for (let k = 0; k < 8; k++) {
            weights[k] =
              (k & 4 ? share[b] : 1 - share[b]) *
              (k & 2 ? share[g] : 1 - share[g]) *
              (k & 1 ? share[r] : 1 - share[r]);
            total[(corner + steps[k]) / 3] += weights[k];
          }
          for (let c = 0; c < 3; c++) {
            let got = 0;
            for (let k = 0; k < 8; k++) {
              got += weights[k] * data[corner + steps[k] + c];
            }
            // Past black or white it is black or white.
            const left = wanted[sample + c] - (got < 0 ? 0 : got > 1 ? 1 : got);
            if (!left) continue;
            for (let k = 0; k < 8; k++) {
              off[corner + steps[k] + c] += weights[k] * left;
            }
          }
        }
      }
    }
    for (let i = 0; i < data.length; i++) {
      const all = total[Math.floor(i / 3)];
      if (!all) continue;
      const next = data[i] + (off[i] / all) * 1.5;
      data[i] = Math.min(1 + PAST, Math.max(-PAST, next));
    }
  }
  return table;
}
