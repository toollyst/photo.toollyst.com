'use client';

import type { Size, TextLetters } from '@photo/engine';
import type { CSSProperties } from 'react';

import { dragOnStage } from '../../../shared/lib/stage/drag-on-stage';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { pickLetters, type Typing } from '../../../shared/model/tools/typing';

/** The two ends of what is picked, each a knob for a finger to drag. */
export function PickedEnds({
  photoId,
  typing: { start, end },
  letters,
  frame,
}: {
  photoId: string;
  typing: Typing;
  letters: TextLetters;
  frame: Size;
}) {
  const finger = useFinger();
  if (!finger || start === end) return null;
  return ([start, end] as const).map((index, i) => {
    const line = letters.caret(index, i === 1);
    if (!line) return null;
    // Over its line at the start, under it at the end: neither covers the letters.
    const [x, y] = line[i];
    const other = i ? start : end;
    return (
      <button
        // biome-ignore lint/suspicious/noArrayIndexKey: the two ends
        key={i}
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        data-picked-end={i ? 'end' : 'start'}
        style={
          {
            left: `${(100 * x) / frame.width}%`,
            top: `${(100 * y) / frame.height}%`,
          } as CSSProperties
        }
        className="absolute flex size-11 -translate-1/2 touch-none items-center justify-center"
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          dragOnStage(event, {
            photoId,
            frame,
            slop: 0,
            move: ({ at }) => {
              const to = letters.at(at.x, at.y).index;
              if (to === other) return;
              pickLetters({
                start: Math.min(to, other),
                end: Math.max(to, other),
                back: to < other,
              });
            },
            end: () => {},
          });
        }}
      >
        <span className="size-3.5 rounded-full border-2 border-white bg-brand shadow-float" />
      </button>
    );
  });
}
