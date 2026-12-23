'use client';

import { cn, type Photo, useIsPhone, usePointDrag } from '@photo/editor';
import { useRef } from 'react';

import { SettingsBeside } from '../../../features/all-settings';
import { barTarget, layerBarFor } from '../../../shared/lib/layer-bars';
import { useBeginner } from '../../../shared/model/beginner';
import { useClearOfPoints } from '../lib/use-clear-of-points';

/**
 * The selection's bar when it rises over the dock (a tool, which works on
 * the whole photo): where Looks and Adjust open, so the photo stays clear.
 * On a phone every bar is here, as wide as the screen, sliding sideways
 * when it holds more. Not while one of the dock's popovers is open. It
 * covers no place dragged on the photo, and is out of sight while one is.
 */
export function DockBar({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const popped = useBeginner((s) => !!s.pop);
  const phone = useIsPhone();
  const target = barTarget(photo);
  const ref = useRef<HTMLDivElement>(null);
  const dragging = usePointDrag((s) => s.dragging);
  const by = useClearOfPoints(
    ref,
    phone || popped || !target ? null : `${target.id} ${target.enabled}`,
  );
  if (popped || target === undefined) return null;
  const bar = layerBarFor(target, photo);
  if (!bar || (bar.at !== 'dock' && !phone)) return null;
  return (
    <div
      ref={ref}
      data-bar={bar.id}
      style={phone ? undefined : { marginLeft: by }}
      className={cn(
        'relative w-max max-w-[calc(100%-32px)] animate-in fade-in-0 slide-in-from-bottom-2 duration-300 ease-spring motion-reduce:animate-none',
        // The bar takes the row, and slides sideways when it holds more.
        phone &&
          '[&>*]:w-full [&>*]:max-w-full [&>*]:overflow-x-auto [&>*]:scrollbar-none [&>[role=toolbar]>*]:shrink-0',
        !phone &&
          'transition-opacity duration-150 motion-reduce:transition-none',
        !phone && dragging && 'pointer-events-none opacity-0',
        className,
      )}
    >
      <bar.Bar photo={photo} step={target} />
      <SettingsBeside photo={photo} at="above" />
    </div>
  );
}
