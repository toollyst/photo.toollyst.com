'use client';

import type { Size, TextLetters } from '@photo/engine';

import { OnPicture } from '../../../shared/ui/stage/drawn-line';

type XY = readonly [number, number];

const line = (points: readonly XY[]) =>
  points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('');

/** The bottoms of the rows of letters [from, to): where a line under them runs. */
const under = (letters: TextLetters, from: number, to: number) =>
  letters
    .shapes(from, to)
    // Along the top and back along the bottom: the second half, turned round.
    .map((shape) => line(shape.slice(shape.length / 2).reverse()))
    .join('');

const HAIR = 'fill-none [vector-effect:non-scaling-stroke]';

/** What a press would type in: a line under each row of the text's letters. */
export const TextUnder = ({
  letters,
  frame,
}: {
  letters: TextLetters;
  frame: Size;
}) => {
  const d = under(letters, 0, letters.length);
  return (
    <OnPicture frame={frame}>
      <path data-text-under d={d} className={`${HAIR} stroke-white stroke-3`} />
      <path d={d} className={`${HAIR} stroke-brand stroke-[1.5]`} />
    </OnPicture>
  );
};

/** What is picked in a text, the caret, and the letters an input method still has. */
export function TypingOver({
  letters,
  frame,
  start,
  end,
  caret,
  before,
  composing,
  styled,
}: {
  letters: TextLetters;
  frame: Size;
  start: number;
  end: number;
  caret: number;
  before: boolean;
  composing: { start: number; end: number } | null;
  /** What is picked is outlined only: how it is set is what is looked at. */
  styled: boolean;
}) {
  const at = start === end ? letters.caret(caret, before) : null;
  const d = at && line(at);
  return (
    <OnPicture frame={frame}>
      {start < end ? (
        <path
          data-letters-picked={`${start}-${end}`}
          d={letters
            .shapes(start, end)
            .map((shape) => `${line(shape)}Z`)
            .join('')}
          className={styled ? `${HAIR} stroke-brand stroke-1` : 'fill-brand/35'}
        />
      ) : null}
      {composing && composing.end > composing.start ? (
        <path
          data-composing
          d={under(letters, composing.start, composing.end)}
          className={`${HAIR} stroke-brand stroke-2`}
        />
      ) : null}
      {d ? (
        // Drawn anew at each place it goes to: it is seen there at once.
        <g
          key={d}
          data-caret={caret}
          className="animate-caret-blink motion-reduce:animate-none"
        >
          <path d={d} className={`${HAIR} stroke-white stroke-3`} />
          <path d={d} className={`${HAIR} stroke-black stroke-[1.5]`} />
        </g>
      ) : null}
    </OnPicture>
  );
}
