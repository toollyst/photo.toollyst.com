/*
 * How well photos fit some words, both as numbers of the same kind (the
 * `looks` model's): the more two point the same way, the better. A photo's
 * are kept as whole numbers, a byte each: fifty thousand are 38 MB, and
 * none changes its place by it.
 */

/** How many numbers each has. */
export const LOOK_NUMBERS = 768;

/** What a photo shows, in a byte a number, its largest 127. */
export function packLook(numbers: ArrayLike<number>): Int8Array {
  let most = 0;
  for (let i = 0; i < numbers.length; i++) {
    most = Math.max(most, Math.abs(numbers[i]));
  }
  const scale = most ? 127 / most : 0;
  return Int8Array.from(numbers, (each) => Math.round(each * scale));
}

/** How large the numbers of each photo are together: what `closeness` is made even by, counted once. */
export function lookSizes(looks: Int8Array): Float32Array {
  const sizes = new Float32Array(Math.floor(looks.length / LOOK_NUMBERS));
  for (let n = 0, at = 0; n < sizes.length; n++) {
    let own = 0;
    for (let i = 0; i < LOOK_NUMBERS; i++, at++) own += looks[at] * looks[at];
    sizes[n] = Math.sqrt(own);
  }
  return sizes;
}

/**
 * How close photos are to the words, −1 to 1, written to `close` by their
 * place, from the `from`th to before the `to`th: `looks` has them one after
 * another, `sizes` is theirs.
 */
export function closeness(
  words: Float32Array,
  looks: Int8Array,
  sizes: Float32Array,
  close: Float32Array,
  from = 0,
  to = sizes.length,
) {
  let size = 0;
  for (const each of words) size += each * each;
  size = Math.sqrt(size);
  for (let n = from, at = from * LOOK_NUMBERS; n < to; n++) {
    // Four sums at once: one waits for the number before it.
    let [a, b, c, d] = [0, 0, 0, 0];
    for (let i = 0; i < LOOK_NUMBERS; i += 4, at += 4) {
      a += looks[at] * words[i];
      b += looks[at + 1] * words[i + 1];
      c += looks[at + 2] * words[i + 2];
      d += looks[at + 3] * words[i + 3];
    }
    const both = sizes[n] * size;
    close[n] = both ? (a + b + c + d) / both : 0;
  }
}

/** Less close than this, a photo shows something else. */
const LEAST = 0.045;
/** And less than this part as close as the closest. */
const OF_CLOSEST = 0.6;

/** Which photos fit, by their place, the closest first: at most `most`. */
export function closest(close: Float32Array, most = 200): number[] {
  let top = 0;
  for (const each of close) top = Math.max(top, each);
  const least = Math.max(LEAST, top * OF_CLOSEST);
  const fit: number[] = [];
  close.forEach((each, at) => {
    if (each >= least) fit.push(at);
  });
  return fit.sort((a, b) => close[b] - close[a] || a - b).slice(0, most);
}
