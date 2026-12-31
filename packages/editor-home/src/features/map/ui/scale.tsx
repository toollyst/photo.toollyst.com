'use client';

import { kmPerPixel, scaleLength } from '@photo/doc';

import { cn } from '@photo/editor';
import { useMap } from '../../../shared/model/map';

/** The longest the bar is, in px. */
const LONGEST = 96;

/** How far a length on the map is. */
export function Scale({
  isOver,
}: {
  /** Over streets, which would hide it. */ isOver: boolean;
}) {
  const view = useMap((s) => s.view);
  if (!view) return null;
  const perPixel = kmPerPixel(view);
  const km = scaleLength(perPixel * LONGEST);
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none grid justify-items-start gap-0.5 rounded-md font-mono text-2xs text-map-word tabular-nums',
        isOver && 'bg-popover/85 px-1.5 pt-0.5 pb-1',
      )}
    >
      {km < 1 ? `${Math.round(km * 1000)} m` : `${km} km`}
      <span
        className="h-1 border-x border-b border-current"
        style={{ width: km / perPixel }}
      />
    </span>
  );
}
