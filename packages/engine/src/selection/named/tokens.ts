/*
 * Words as the text half of a CLIP model takes them: the numbers of the
 * pieces they are made of. Its vocabulary is the 256 bytes, the same at the
 * end of a word, then each merge of its list in turn, so the list is all
 * there is to know. Any language: what isn't Latin is its bytes, merged.
 */

const END = '</w>';
/** The first merges stand after the bytes, alone and at the end of a word. */
const BYTES = 256;
/** Words and numbers apart, a digit at a time, and what is neither together. */
const PIECES = /'s|'t|'re|'ve|'m|'ll|'d|\p{L}+|\p{N}|[^\s\p{L}\p{N}]+/giu;

/** Each byte as a letter that can be seen: itself where it can, else one past Latin-1. */
const LETTERS = (() => {
  const seen = (byte: number) =>
    (byte >= 33 && byte <= 126) ||
    (byte >= 161 && byte <= 172) ||
    (byte >= 174 && byte <= 255);
  const letters: string[] = [];
  let next = BYTES;
  for (let byte = 0; byte < BYTES; byte++) {
    letters.push(String.fromCharCode(seen(byte) ? byte : next++));
  }
  return letters;
})();

/** The order of the bytes in the vocabulary: those that can be seen first. */
const BYTE_ORDER = LETTERS.map((letter, byte) => ({ letter, byte }))
  .sort(
    (a, b) =>
      Number(a.letter.charCodeAt(0) >= BYTES) -
        Number(b.letter.charCodeAt(0) >= BYTES) || a.byte - b.byte,
  )
  .map(({ letter }) => letter);

export type WordPieces = {
  /** The pieces of some words, begun and ended as the model wants, `most` at the most. */
  of: (words: string, most: number) => number[];
};

/** Reads the merges (`merges.txt`: its first line says what it is, then two pieces a line). */
export function wordPieces(merges: string): WordPieces {
  const ids = new Map<string, number>();
  for (const letter of BYTE_ORDER) ids.set(letter, ids.size);
  for (const letter of BYTE_ORDER) ids.set(letter + END, ids.size);
  const rank = new Map<string, number>();
  for (const line of merges.split('\n').slice(1)) {
    const [left, right] = line.trimEnd().split(' ');
    if (!right) continue;
    rank.set(`${left} ${right}`, rank.size);
    ids.set(left + right, ids.size);
  }
  const start = ids.size;
  const encoder = new TextEncoder();

  /** One word, its bytes merged as the list has it, the first of the list first. */
  const merged = (word: string): number[] => {
    let parts = Array.from(encoder.encode(word), (byte) => LETTERS[byte]);
    parts[parts.length - 1] += END;
    for (;;) {
      let best = Number.POSITIVE_INFINITY;
      let pair = '';
      for (let i = 0; i + 1 < parts.length; i++) {
        const each = `${parts[i]} ${parts[i + 1]}`;
        const at = rank.get(each) ?? Number.POSITIVE_INFINITY;
        if (at < best) [best, pair] = [at, each];
      }
      if (!pair) break;
      const next: string[] = [];
      for (let i = 0; i < parts.length; i++) {
        if (`${parts[i]} ${parts[i + 1]}` === pair) {
          next.push(parts[i] + parts[i + 1]);
          i++;
        } else next.push(parts[i]);
      }
      parts = next;
    }
    return parts.map((part) => ids.get(part) as number);
  };

  return {
    of(words, most) {
      const text = words.normalize('NFC').toLowerCase();
      const pieces = [...text.matchAll(PIECES)].flatMap(([piece]) =>
        merged(piece),
      );
      return [start, ...pieces.slice(0, most - 2), start + 1];
    },
  };
}
