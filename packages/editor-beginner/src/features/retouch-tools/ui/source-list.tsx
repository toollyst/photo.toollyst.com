'use client';

import { cn, type Photo, usePhotoStore, useT } from '@photo/editor';
import { CrosshairIcon, ImageIcon, XIcon } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';

import { BarTile } from '../../../shared/ui/glass';
import type { PaintTool } from '../model/settings';
import {
  dropSource,
  pickSource,
  type Source,
  useSource,
  useSourcesPut,
} from '../model/source';

/** What is at a place, as it lands but for its size. */
function Seen({ source: { picture, turn } }: { source: Source }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const { current } = canvas;
    if (!current || !picture) return;
    current.width = picture.width;
    current.height = picture.height;
    current.getContext('2d')?.drawImage(picture, 0, 0);
  }, [picture]);
  return picture ? (
    <canvas
      ref={canvas}
      style={{
        transform: `rotate(${turn.angle}deg) scale(${Math.sign(turn.width)}, ${Math.sign(turn.height)})`,
      }}
      className="size-full rounded-full"
    />
  ) : (
    <CrosshairIcon aria-hidden="true" className="size-4" />
  );
}

/**
 * The places a tool may copy from, each with what is there, the newest
 * first: those put on this photo and on the others that are open. Pressed,
 * it is copied from again, as large and turned as it was left.
 */
export function SourceList({ photo, tool }: { photo: Photo; tool: PaintTool }) {
  const t = useT();
  const { id } = photo;
  const all = useSourcesPut(tool);
  const now = useSource(id, tool);
  const photos = usePhotoStore((s) => s.photos);
  if (!all.length) return null;
  return (
    <div className="flex min-w-0 items-center gap-1">
      <div
        role="toolbar"
        aria-label={t('Places to copy from')}
        className="scrollbar-none -m-1 flex min-w-0 flex-1 gap-1 overflow-x-auto p-1"
      >
        {all.map((source, i) => {
          const n = all.length - i;
          const name =
            source.photoId === id ? null : photos[source.photoId]?.name;
          return (
            <button
              key={source.id}
              type="button"
              data-source={n}
              aria-pressed={source === now}
              aria-label={
                name
                  ? t('Source {n}, on “{name}”', { n, name })
                  : t('Source {n}', { n })
              }
              title={name ?? undefined}
              onClick={() => pickSource(id, tool, source.id)}
              className={cn(
                'relative grid size-9 shrink-0 place-items-center rounded-full bg-foreground/5 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11',
                source === now && 'shadow-[0_0_0_2px_var(--brand)]',
              )}
            >
              <Seen source={source} />
              {name ? (
                <span
                  aria-hidden="true"
                  className="absolute -right-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full bg-background text-foreground ring-1 ring-border"
                >
                  <ImageIcon className="size-2.5" />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <BarTile
        data-source-drop
        label={t('Remove this source')}
        disabled={!now}
        onClick={() => now && dropSource(id, tool, now.id)}
        icon={<XIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </div>
  );
}
