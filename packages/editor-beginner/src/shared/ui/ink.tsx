'use client';

import type { Size } from '@photo/engine';

import { type Ink, useInk } from '../model/tools/ink';
import { OnPicture } from './stage/drawn-line';

/** How much of a fill shows that goes under what is there. */
export const UNDER = 0.6;

/** A line under the hand, or let go of, as what it becomes looks. */
const Drawn = ({
  ink: { d, fill, stroke, width, takes, under },
}: {
  ink: Ink;
}) => (
  <path
    d={d}
    // The person's own colors, not the app's.
    fill={fill ?? 'none'}
    fillOpacity={under ? UNDER : undefined}
    stroke={takes ? undefined : (stroke ?? 'none')}
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={takes && (fill ? 'fill-white/60' : 'stroke-white/60')}
  />
);

/** What a hand draws on the photo now, and what it let go of until the photo is drawn with it. */
export function InkOver({
  photoId,
  frame,
  live,
}: {
  photoId: string;
  frame: Size;
  live?: Ink | null;
}) {
  const left = useInk((s) => s.left);
  const own = left.filter((each) => each.photoId === photoId);
  if (!live && !own.length) return null;
  return (
    <OnPicture frame={frame}>
      <g data-ink={own.length}>
        {own.map(({ id, ink }) => (
          <Drawn key={id} ink={ink} />
        ))}
        {live ? <Drawn ink={live} /> : null}
      </g>
    </OnPicture>
  );
}
