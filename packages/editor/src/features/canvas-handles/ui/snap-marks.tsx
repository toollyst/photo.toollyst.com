'use client';

import type { Size, SnapGap, SnapLine } from '@photo/engine';

import { cn } from '../../../shared/lib/utils';

/** What a moved box landed on, in pixels of a picture `frame` big. */
export type SnapMarksState = {
  lines: SnapLine[];
  gaps: SnapGap[];
  frame: Size;
};

/**
 * The lines a moved box landed on (guides, edges, middles) and the equal
 * spaces it keeps, as Illustrator's smart guides show them while it moves.
 */
export function SnapMarks({ marks }: { marks: SnapMarksState | null }) {
  if (!marks) return null;
  const { frame } = marks;
  const share = (value: number, axis: 'x' | 'y') =>
    `${(value / (axis === 'x' ? frame.width : frame.height)) * 100}%`;
  const other = (axis: 'x' | 'y') => (axis === 'x' ? 'y' : 'x');
  return (
    <>
      {marks.lines.map((line) => (
        <span
          key={`${line.axis}${line.at}`}
          aria-hidden="true"
          data-snap={line.kind}
          className={cn(
            'pointer-events-none absolute bg-brand',
            line.axis === 'x' ? 'w-px' : 'h-px',
          )}
          style={
            line.axis === 'x'
              ? {
                  left: share(line.at, 'x'),
                  top: share(line.from, 'y'),
                  height: share(line.to - line.from, 'y'),
                }
              : {
                  top: share(line.at, 'y'),
                  left: share(line.from, 'x'),
                  width: share(line.to - line.from, 'x'),
                }
          }
        />
      ))}
      {marks.gaps.map((gap) => (
        <span
          key={`${gap.axis}${gap.from}`}
          aria-hidden="true"
          data-snap="spacing"
          className={cn(
            'pointer-events-none absolute bg-brand/70',
            gap.axis === 'x' ? 'h-px' : 'w-px',
          )}
          style={
            gap.axis === 'x'
              ? {
                  top: share(gap.at, other('x')),
                  left: share(gap.from, 'x'),
                  width: share(gap.to - gap.from, 'x'),
                }
              : {
                  left: share(gap.at, other('y')),
                  top: share(gap.from, 'y'),
                  height: share(gap.to - gap.from, 'y'),
                }
          }
        />
      ))}
    </>
  );
}
