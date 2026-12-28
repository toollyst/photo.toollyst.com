/** Letters twice as wide as a Latin one: Hangul, kana, Han, full-width forms, emoji. */
const WIDE =
  /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]|\p{Extended_Pictographic}/u;

/** Capitals and digits are a little wider than what is mostly written. */
const BROAD = /[\p{Lu}\d]/u;

const widthOf = (letter: string) =>
  WIDE.test(letter) ? 2 : BROAD.test(letter) ? 1.3 : 1;

/**
 * A name as wide as `most` Latin letters at the most, its middle left out
 * when it is longer: for a line that can't grow. Its start says more than
 * its end does.
 */
export function narrowed(name: string, most: number): string {
  const letters = [...name];
  const width = letters.reduce((sum, letter) => sum + widthOf(letter), 0);
  if (width <= most) return name;
  const take = (from: string[], room: number) => {
    let left = room;
    const taken: string[] = [];
    for (const letter of from) {
      left -= widthOf(letter);
      if (left < 0) break;
      taken.push(letter);
    }
    return taken;
  };
  const head = take(letters, Math.ceil((most - 1) * 0.6));
  const tail = take(letters.toReversed(), Math.floor((most - 1) * 0.4));
  return `${head.join('')}…${tail.reverse().join('')}`;
}

/** A name as a notice says it: with a few words before it, on one line. */
export const noticeName = (name: string) => narrowed(name, 24);
