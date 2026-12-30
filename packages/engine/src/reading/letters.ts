import { type Drawn, inkBox } from './likeness';

/*
 * What a line says, from the reading model's answer: at each step along the
 * line, how surely each letter is there. Pure.
 */

export type LineRead = {
  text: string;
  /** How sure it is of its letters, 0–1. */
  sure: number;
  /** Where along the line the middle of each letter is, 0–1. */
  at: number[];
};

/** The letters of an answer of `steps` rows, each `letters.length + 1` long: none first, then each of `letters`. */
export function readLetters(
  answer: ArrayLike<number>,
  steps: number,
  letters: readonly string[],
): LineRead {
  const wide = letters.length + 1;
  const seen: { letter: string; from: number; to: number }[] = [];
  let total = 0;
  let count = 0;
  let last = 0;
  for (let step = 0; step < steps; step++) {
    let best = 0;
    for (let each = 1; each < wide; each++)
      if (answer[step * wide + each] > answer[step * wide + best]) best = each;
    if (best && best === last) seen[seen.length - 1].to = step;
    else if (best) {
      seen.push({ letter: letters[best - 1], from: step, to: step });
      total += answer[step * wide + best];
      count += 1;
    }
    last = best;
  }
  while (seen.at(-1)?.letter === ' ') seen.pop();
  while (seen[0]?.letter === ' ') seen.shift();
  return {
    text: seen.map(({ letter }) => letter).join(''),
    sure: count ? total / count : 0,
    at: seen.map(({ from, to }) => (from + to + 1) / 2 / steps),
  };
}

const HANGUL = /[가-힣]/;

/** A gap this much wider than the usual one, in shares of the letters' height, is a space. */
const SPACE = 0.17;

/**
 * What was read with the spaces the model left out: where the ink of two
 * letters is further apart than it is between the others.
 */
export function withSpaces(
  { text, sure, at }: LineRead,
  { cover, width, height }: Drawn,
): LineRead {
  const letters = [...text];
  const box = inkBox({ cover, width, height });
  if (!box || letters.length < 3) return { text, sure, at };
  const empty = new Uint8Array(width).fill(1);
  for (let y = box.top; y < box.bottom; y++)
    for (let x = 0; x < width; x++) if (cover[y * width + x] > 96) empty[x] = 0;
  /** The widest gap between the middles of two letters. */
  const gap = (from: number, to: number) => {
    let [most, run] = [0, 0];
    for (let x = Math.floor(from * width); x < to * width; x++) {
      run = empty[x] ? run + 1 : 0;
      most = Math.max(most, run);
    }
    return most;
  };
  const gaps = letters.slice(1).map((letter, i) =>
    // The model knows the spaces of other scripts.
    letter !== ' ' &&
    letters[i] !== ' ' &&
    (HANGUL.test(letter) || HANGUL.test(letters[i]))
      ? gap(at[i], at[i + 1])
      : null,
  );
  const known = gaps.filter((each) => each !== null).sort((a, b) => a - b);
  const usual = known[Math.floor((known.length - 1) / 3)] ?? 0;
  const wide = usual + SPACE * (box.bottom - box.top);
  const all = letters.flatMap((letter, i) => {
    const between = gaps[i];
    return between !== null && between !== undefined && between > wide
      ? [[letter, at[i]] as const, [' ', (at[i] + at[i + 1]) / 2] as const]
      : [[letter, at[i]] as const];
  });
  return {
    text: all.map(([letter]) => letter).join(''),
    sure,
    at: all.map(([, place]) => place),
  };
}
