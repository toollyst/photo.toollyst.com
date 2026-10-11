'use client';

import { cn, type Photo } from '@photo/editor';

import { barTarget, layerBarFor } from '../../../shared/lib/layer-bars';
import { useBeginner } from '../../../shared/model/beginner';

/**
 * The selection's bar when it rises over the dock (a tool, which works on
 * the whole photo): where Looks and Adjust open, so the photo stays clear.
 * Not while one of those is open.
 */
export function DockBar({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const popped = useBeginner((s) => !!s.pop);
  const target = barTarget(photo);
  if (popped || target === undefined) return null;
  const bar = layerBarFor(target, photo);
  if (bar?.at !== 'dock') return null;
  return (
    <div
      data-bar={bar.id}
      className={cn(
        'w-max max-w-[calc(100%-32px)] animate-in fade-in-0 slide-in-from-bottom-2 duration-300 ease-spring motion-reduce:animate-none',
        className,
      )}
    >
      <bar.Bar photo={photo} step={target} />
    </div>
  );
}
