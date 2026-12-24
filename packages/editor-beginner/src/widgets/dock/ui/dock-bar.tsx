'use client';

import {
  cn,
  type Photo,
  useHeldTool,
  useIsPhone,
  useTools,
} from '@photo/editor';
import { type CSSProperties, useRef, useState } from 'react';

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
  photo: now,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const cropping = useHeldTool(now.id) === 'crop';
  const popped = useBeginner((s) => s.adjusting) || cropping;
  const phone = useIsPhone();
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useTools((s) => s.dragging);
  // Out of sight, its settings wait: drawn at every move, they would take
  // the better part of the time the point has to follow the hand.
  const [before, setBefore] = useState(now);
  if (!dragging && before !== now) setBefore(now);
  const photo = dragging ? before : now;
  const target = barTarget(photo);
  const { by, most } = useClearOfPoints(
    ref,
    popped || !target ? null : `${target.id} ${target.enabled}`,
    !phone,
  );
  if (popped || target === undefined) return null;
  const bar = layerBarFor(target, photo);
  if (!bar || (bar.at !== 'dock' && !phone)) return null;
  return (
    <div
      ref={ref}
      data-bar={bar.id}
      style={
        {
          marginLeft: phone ? undefined : by,
          '--most': most === undefined ? undefined : `${most}px`,
        } as CSSProperties
      }
      className={cn(
        'relative w-max max-w-[calc(100%-32px)] animate-in fade-in-0 slide-in-from-bottom-2 duration-300 ease-spring motion-reduce:animate-none',
        // The bar takes the row, and slides sideways when it holds more.
        phone &&
          '[&>*]:w-full [&>*]:max-w-full [&>*]:overflow-x-auto [&>*]:scrollbar-none [&>[role=toolbar]>*]:shrink-0',
        'transition-opacity duration-150 motion-reduce:transition-none',
        dragging && 'pointer-events-none opacity-0',
        most !== undefined && '[&>section]:max-h-(--most)',
        className,
      )}
    >
      <bar.Bar photo={photo} step={target} />
      <SettingsBeside photo={photo} at="above" />
    </div>
  );
}
