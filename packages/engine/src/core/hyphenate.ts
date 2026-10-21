/*
 * Where a word may break with a hyphen, by Liang's patterns (TeX's, and
 * Photoshop's and Illustrator's Hyphenate): each pattern gives numbers
 * between letters, the highest at a place wins, and an odd one there is a
 * place to break. Exceptions name a word's breaks outright. Plain data and
 * math: the patterns come as their text, one a line or space apart.
 */

/** Finds a word's breaks: after which letters (1 … length − 1) it may break. */
export type Hyphenator = (word: string) => number[];

/** Photoshop's Hyphenation settings, as a word is broken. */
export type HyphenRules = {
  /** Words shorter than this many letters never break. */
  minWord: number;
  /** At least this many letters before a break. */
  afterFirst: number;
  /** At least this many letters after a break. */
  beforeLast: number;
  /** Words starting with a capital break too. */
  capitalized: boolean;
};

export const HYPHEN_RULES: HyphenRules = {
  minWord: 5,
  afterFirst: 2,
  beforeLast: 2,
  capitalized: true,
};

/** Apostrophes of either kind read as one. */
const plain = (text: string) => text.toLowerCase().replace(/’/g, "'");

/**
 * A hyphenator from patterns ("a1b", ".ach4": a dot marks a word's edge)
 * and exceptions ("as-so-ciate"), each list a line or a space apart.
 */
export function readHyphenation(patterns: string, exceptions = ''): Hyphenator {
  const table = new Map<string, number[]>();
  let longest = 0;
  for (const pattern of patterns.split(/\s+/)) {
    if (!pattern || pattern.startsWith('%')) continue;
    const letters: string[] = [];
    const values: number[] = [0];
    for (const char of Array.from(plain(pattern))) {
      if (/[0-9]/.test(char)) values[values.length - 1] = Number(char);
      else {
        letters.push(char);
        values.push(0);
      }
    }
    const key = letters.join('');
    table.set(key, values);
    longest = Math.max(longest, letters.length);
  }
  const known = new Map<string, number[]>();
  for (const word of exceptions.split(/\s+/)) {
    if (!word) continue;
    const breaks: number[] = [];
    let at = 0;
    for (const char of Array.from(plain(word))) {
      if (char === '-') breaks.push(at);
      else at += 1;
    }
    known.set(plain(word).replace(/-/g, ''), breaks);
  }
  return (word) => {
    const lower = plain(word);
    const exception = known.get(lower);
    if (exception) return exception;
    const letters = Array.from(`.${lower}.`);
    const values = new Array<number>(letters.length + 1).fill(0);
    for (let start = 0; start < letters.length; start++) {
      let key = '';
      for (
        let end = start;
        end < Math.min(letters.length, start + longest);
        end++
      ) {
        key += letters[end];
        const found = table.get(key);
        if (!found) continue;
        for (const [index, value] of found.entries()) {
          values[start + index] = Math.max(values[start + index], value);
        }
      }
    }
    // values[i] sits before letters[i]: before the word's letter i − 1.
    const length = letters.length - 2;
    const breaks: number[] = [];
    for (let after = 1; after < length; after++) {
      if (values[after + 1] % 2 === 1) breaks.push(after);
    }
    return breaks;
  };
}

/**
 * The places `word` may break under `rules`: after which of its letters.
 * Only its letters count; what is around them (quotes, a comma) never
 * breaks and never counts toward the limits.
 */
export function hyphenPoints(
  hyphenator: Hyphenator,
  word: string,
  rules: HyphenRules = HYPHEN_RULES,
): number[] {
  const chars = Array.from(word);
  const isLetter = (char: string) => /\p{L}/u.test(char);
  let first = 0;
  while (first < chars.length && !isLetter(chars[first])) first += 1;
  let end = chars.length;
  while (end > first && !isLetter(chars[end - 1])) end -= 1;
  const core = chars.slice(first, end);
  // A word with what isn't a letter inside (a hyphen, a slash, digits) is
  // left as it is.
  if (core.length < Math.max(rules.minWord, 2) || !core.every(isLetter)) {
    return [];
  }
  if (!rules.capitalized && core[0] !== core[0].toLowerCase()) return [];
  return hyphenator(core.join(''))
    .filter(
      (after) =>
        after >= rules.afterFirst && core.length - after >= rules.beforeLast,
    )
    .map((after) => first + after);
}
