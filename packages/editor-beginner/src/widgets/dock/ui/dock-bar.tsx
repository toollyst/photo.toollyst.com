'use client';

import { cn, type Photo, useIsPhone } from '@photo/editor';

import { SettingsBeside } from '../../../features/all-settings';
import { barTarget, layerBarFor } from '../../../shared/lib/layer-bars';
import { useBeginner } from '../../../shared/model/stage/beginner';

/**
 * The selection's bar when it rises over the dock (a tool, which works on
 * the whole photo): where Looks and Adjust open, so the photo stays clear.
 * On a phone every bar is here, as wide as the screen, sliding sideways
 * when it holds more. Not while one of the dock's popovers is open.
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
  if (popped || target === undefined) return null;
  const bar = layerBarFor(target, photo);
  if (!bar || (bar.at !== 'dock' && !phone)) return null;
  return (
    <div
      data-bar={bar.id}
      className={cn(
        'relative w-max max-w-[calc(100%-32px)] animate-in fade-in-0 slide-in-from-bottom-2 duration-300 ease-spring motion-reduce:animate-none',
        // The bar takes the row, and slides sideways when it holds more.
        phone &&
          '[&>*]:w-full [&>*]:max-w-full [&>*]:overflow-x-auto [&>*]:scrollbar-none [&>[role=toolbar]>*]:shrink-0',
        className,
      )}
    >
      <bar.Bar photo={photo} step={target} />
      <SettingsBeside photo={photo} at="above" />
    </div>
  );
}
