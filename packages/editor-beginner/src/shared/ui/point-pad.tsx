'use client';

import type { PlacePoint } from '@photo/doc';
import { cn, msg, useT } from '@photo/editor';
import type { KeyboardEvent } from 'react';

const PLACES = [0, 0.5, 1] as const;
const NAMES = [
  [msg('Top left'), msg('Top'), msg('Top right')],
  [msg('Left'), msg('Center'), msg('Right')],
  [msg('Bottom left'), msg('Bottom'), msg('Bottom right')],
];

/** The point of a box that a change is made about: one of nine, the arrow keys going from one to the next. */
export function PointPad({
  label,
  value: [x, y],
  onChange,
  className,
}: {
  label: string;
  value: PlacePoint;
  onChange: (point: PlacePoint) => void;
  className?: string;
}) {
  const t = useT();
  const go = (event: KeyboardEvent<HTMLElement>) => {
    const by = {
      ArrowLeft: [-0.5, 0],
      ArrowRight: [0.5, 0],
      ArrowUp: [0, -0.5],
      ArrowDown: [0, 0.5],
    }[event.key];
    if (!by) return;
    event.preventDefault();
    const at = (n: number) => Math.max(0, Math.min(1, n));
    const next: PlacePoint = [at(x + by[0]), at(y + by[1])];
    onChange(next);
    event.currentTarget
      .querySelector<HTMLElement>(`[data-of-nine="${next.join(' ')}"]`)
      ?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={go}
      className={cn('grid w-max grid-cols-3 rounded-lg bg-input/50', className)}
    >
      {PLACES.map((down, row) =>
        PLACES.map((across, column) => {
          const on = across === x && down === y;
          return (
            // biome-ignore lint/a11y/useSemanticElements: a dot of a pad, moved among by the arrow keys both ways
            <button
              key={`${across} ${down}`}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={t(NAMES[row][column])}
              title={t(NAMES[row][column])}
              tabIndex={on ? 0 : -1}
              data-of-nine={`${across} ${down}`}
              onClick={() => onChange([across, down])}
              className="grid size-6 place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  on
                    ? 'bg-foreground ring-2 ring-foreground/25'
                    : 'bg-muted-foreground/50',
                )}
              />
            </button>
          );
        }),
      )}
    </div>
  );
}
