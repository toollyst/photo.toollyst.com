'use client';

import type { Size, TextLetters } from '@photo/engine';

import { OnPicture } from '../../../shared/ui/stage/drawn-line';

type XY = [number, number];

/**
 * What each letter with nothing to see shows as, drawn in a square about
 * its middle from −1 to 1 each way: a dot for a space, an arrow for a tab,
 * ↵ and ¶ where a line and a paragraph end.
 */
const MARKS: Readonly<Record<string, string>> = {
  ' ': 'M-.15 0A.15 .15 0 1 0 .15 0A.15 .15 0 1 0-.15 0Z',
  '\t': 'M-.9 0H.9M.4-.4L.9 0L.4 .4',
  '\u2028': 'M.7-.7V.1H-.7M-.3-.3L-.7 .1L-.3 .5',
  '\n': 'M.1 .8V-.8M.5 .8V-.8M.6-.8H-.1A.4 .4 0 0 0-.1 0H.1',
  '\u00ad': 'M-.5 0H.5V.4',
};
/** A space that holds its words together, or one that isn't as wide as a space. */
const HOLDING = 'M-.3 0A.3 .3 0 1 0 .3 0A.3 .3 0 1 0-.3 0Z';
const BAR = 'M0-.8V.8';

const markOf = (letter: string): string | null =>
  MARKS[letter] ??
  (/[\u00a0\u2000-\u200a\u202f\u3000]/.test(letter)
    ? HOLDING
    : /[\u200b-\u200f\u2060]/.test(letter)
      ? BAR
      : null);

/** The letters of a text with nothing to see, each shown where it is (Illustrator's Show Hidden Characters). */
export function HiddenLetters({
  text,
  letters,
  frame,
}: {
  text: string;
  letters: TextLetters;
  frame: Size;
}) {
  const found = Array.from(text).flatMap((letter, index) => {
    const mark = markOf(letter);
    if (!mark) return [];
    const line = letters.caret(index);
    const next = letters.glyph(index);
    if (!line || !next) return [];
    const [[ax, ay], [bx, by]]: [XY, XY] = line;
    const { along, width } = next;
    // In the middle of its own room; one with none stands on the line.
    const wide = letter === '\n' || letter === '\u2028' ? 0 : width / 2;
    const tall = Math.hypot(bx - ax, by - ay);
    const size = tall * 0.16;
    const [ux, uy] = along;
    // From the place it starts, whichever way its line is read.
    const way = letters.fromRight(letters.rowOf(index)) ? -1 : 1;
    const shift = (wide || size * 1.5) * way;
    const x = (ax + bx) / 2 + ux * shift;
    const y = (ay + by) / 2 + uy * shift;
    return [
      {
        index,
        mark,
        at: `translate(${x} ${y}) rotate(${(Math.atan2(uy, ux) * 180) / Math.PI}) scale(${size})`,
      },
    ];
  });
  return (
    <OnPicture frame={frame}>
      <g data-hidden-letters={found.length}>
        {found.map(({ index, mark, at }) => (
          <path
            key={index}
            d={mark}
            transform={at}
            className="fill-none stroke-brand stroke-[1.5] [vector-effect:non-scaling-stroke]"
          />
        ))}
      </g>
    </OnPicture>
  );
}
