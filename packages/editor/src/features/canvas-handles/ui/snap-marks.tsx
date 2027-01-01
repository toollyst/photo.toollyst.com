'use client';

import type { Size, Slant, SnapGap, SnapLine } from '@photo/engine';

import { cn } from '../../../shared/lib/utils';
import { SlantLines } from '../../../shared/ui/slant-lines';

/** What a moved box landed on, in pixels of a picture `frame` big. */
export type SnapMarksState = {
  lines: SnapLine[];
  gaps: SnapGap[];
  /** The slanted guides landed on. */
  slants?: readonly Slant[];
  frame: Size;
};

/**
 * The lines a moved box landed on (guides, edges, middles) and the equal
 * spaces it keeps, with how wide they are in the picture's pixels, while it
 * moves.
 */
export function SnapMarks({ marks }: { marks: SnapMarksState | null }) {
  if (!marks) return null;
  const { frame } = marks;
  const share = (value: number, axis: 'x' | 'y') =>
    `${(value / (axis === 'x' ? frame.width : frame.height)) * 100}%`;
  const other = (axis: 'x' | 'y') => (axis === 'x' ? 'y' : 'x');
  return (
    <>
      {marks.lines.map((line, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: two may lie at one place (a shape's edge on the canvas's middle), and a mark keeps nothing
          key={`line ${index}`}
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
      {marks.slants?.length ? (
        <SlantLines
          data-snap="guide"
          slants={marks.slants}
          frame={frame}
          className="stroke-brand"
        />
      ) : null}
      {marks.gaps.map((gap, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: as the lines
          key={`gap ${index}`}
          aria-hidden="true"
          data-snap="spacing"
          className={cn(
            'pointer-events-none absolute grid place-items-center bg-brand/70',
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
        >
          <span className="stage-upright rounded bg-brand px-1 font-mono text-2xs whitespace-nowrap text-brand-foreground tabular-nums">
            {Math.round(gap.to - gap.from)}
          </span>
        </span>
      ))}
    </>
  );
}
