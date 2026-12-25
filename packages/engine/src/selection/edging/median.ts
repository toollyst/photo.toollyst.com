import type { Size } from '../../core/types';
import type { Steps } from './plane';

/*
 * The middle one of the words (16 bits) round each pixel, over a whole
 * picture: grain and specks narrower than half the square go, a straight
 * edge stays where it is and as sharp as it was. The words in the square
 * are counted by their first 4, 8, 12 and 16 bits and the counts slid along
 * the row, so it is the very word that putting them in order would give,
 * and a wide square takes little more than a narrow one.
 */

/** Counts by the first 4, 8, 12 and 16 bits of a word. */
const COUNTS = [16, 256, 4096, 65536];

/** Each word becomes the middle one of the square `radius` round it, the picture's last pixels going on past its edges. A row a step, in place. */
export function* medianRound(
  words: Uint16Array,
  { width, height }: Size,
  radius: number,
): Steps<void> {
  const side = 2 * radius + 1;
  const middle = (side * side) >> 1;
  // The square's rows as they were: those above the pixel are written over by now.
  const rows = new Uint16Array(side * width);
  const keep = (y: number) =>
    rows.set(words.subarray(y * width, (y + 1) * width), (y % side) * width);
  for (let y = 0; y < Math.min(radius, height); y++) keep(y);
  const starts = new Int32Array(side);
  const [first, second, third, all] = COUNTS.map((n) => new Uint16Array(n));
  const last = width - 1;
  for (let y = 0; y < height; y++) {
    if (y + radius < height) keep(y + radius);
    for (let k = 0; k < side; k++) {
      const row = Math.min(height - 1, Math.max(0, y + k - radius));
      starts[k] = (row % side) * width;
    }
    first.fill(0);
    second.fill(0);
    third.fill(0);
    for (let i = -radius; i <= radius; i++) {
      const x = Math.min(last, Math.max(0, i));
      for (let k = 0; k < side; k++) {
        const word = rows[starts[k] + x];
        first[word >> 12]++;
        second[word >> 8]++;
        third[word >> 4]++;
        all[word]++;
      }
    }
    for (let x = 0, p = y * width; x < width; x++, p++) {
      let left = middle;
      let at = 0;
      while (left >= first[at]) left -= first[at++];
      at <<= 4;
      while (left >= second[at]) left -= second[at++];
      at <<= 4;
      while (left >= third[at]) left -= third[at++];
      at <<= 4;
      while (left >= all[at]) left -= all[at++];
      words[p] = at;
      if (x === last) break;
      const gone = Math.max(0, x - radius);
      const come = Math.min(last, x + radius + 1);
      for (let k = 0; k < side; k++) {
        const was = rows[starts[k] + gone];
        const word = rows[starts[k] + come];
        if (was === word) continue;
        first[was >> 12]--;
        second[was >> 8]--;
        third[was >> 4]--;
        all[was]--;
        first[word >> 12]++;
        second[word >> 8]++;
        third[word >> 4]++;
        all[word]++;
      }
    }
    // Too many to clear them all for every row: only those of the last square.
    for (let x = Math.max(0, last - radius); x <= last; x++) {
      for (let k = 0; k < side; k++) all[rows[starts[k] + x]] = 0;
    }
    yield;
  }
}
