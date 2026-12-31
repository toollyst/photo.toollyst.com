'use client';

import { heldOwn, releaseOwn } from '@photo/doc';
import { type Photo, usePhotoStore, useT } from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';

import { useHeldTries } from '../../../shared/model/tools/held';

/**
 * That a layer the values are on is hidden or locked, so they stay as they
 * are, and the way to turn it back on: Camera RAW is in no list of layers.
 * Over the panel as it scrolls, so it is there wherever a value is tried;
 * each try draws the eye to it.
 */
export function HeldNote({
  photo,
  tools,
}: {
  photo: Photo;
  tools: readonly string[];
}) {
  const t = useT();
  const tries = useHeldTries((s) => s.tries);
  const held = heldOwn(photo, tools);
  if (!held.length) return null;
  const layers = [...new Set(held.map(({ toolId }) => toolId))]
    .map((toolId) => t(getTool(toolId)?.name ?? toolId))
    .join(', ');
  return (
    <div
      data-held
      className="sticky top-(--over,0px) z-10 mt-2 -ml-2 flex flex-wrap items-center gap-2 rounded-lg bg-sidebar p-2 shadow-sm ring-1 ring-border"
    >
      <p
        role="status"
        className="m-0 min-w-0 flex-1 basis-40 text-xs [overflow-wrap:anywhere]"
      >
        <span
          key={tries}
          className="rounded-sm bg-transparent transition-colors duration-1000 motion-reduce:transition-none starting:bg-warning/50"
        >
          {t('Hidden or locked: {layers}. The values stay as they are.', {
            layers,
          })}
        </span>
      </p>
      <Button
        size="sm"
        variant="secondary"
        className="pointer-coarse:h-11"
        onClick={() =>
          usePhotoStore
            .getState()
            .edit(photo.id, (now) => releaseOwn(now, tools))
        }
      >
        {t('Turn back on')}
      </Button>
    </div>
  );
}
