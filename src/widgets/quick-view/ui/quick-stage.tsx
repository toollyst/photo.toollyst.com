'use client';

import { LoaderCircleIcon, SplitSquareHorizontalIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { outputOf, usePhotoStore } from '@/src/entities/photo';
import { ImageStage } from '@/src/features/compare-view';
import { quickGroupOf } from '@/src/features/presets';
import { cn } from '@/src/shared/lib/utils';
import { Button } from '@/src/shared/ui/shadcn/button';

/** Quick view's picture: the active photo as it will save; the original while Compare is held. */
export function QuickStage({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const results = usePhotoStore((s) => s.results[photoId]);
  const computing = usePhotoStore((s) => s.computing[photoId] ?? false);
  const status = usePhotoStore((s) => s.status[photoId]);
  const [holding, setHolding] = useState(false);
  // Let go anywhere, even off the button, and the edit comes back.
  useEffect(() => {
    if (!holding) return;
    const release = () => setHolding(false);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', release);
    };
  }, [holding]);
  if (!photo) return null;
  const output = outputOf(photo, results);
  const recipe = quickGroupOf(photo)?.name;
  const changed = photo.steps.length > 0;
  const before = holding && changed;
  const shown = before ? photo.source : output;
  const hold = (event: React.KeyboardEvent) =>
    (event.key === ' ' || event.key === 'Enter') && !event.repeat;

  return (
    <section
      aria-label="Photo"
      className={cn('relative flex min-h-0 flex-1 flex-col', className)}
    >
      <ImageStage
        image={{
          width: shown.width,
          height: shown.height,
          url: shown.url,
          thumbUrl: shown.thumbUrl,
        }}
        comparing={false}
        labels={{ before: 'Original', after: recipe ?? 'Edited' }}
        alt={`${photo.name}, ${
          before ? 'before' : (recipe ?? (changed ? 'edited' : 'original'))
        }`}
      >
        {before ? (
          <span className="pointer-events-none absolute top-3 left-3 z-20 rounded-md bg-black/60 px-2 py-0.5 font-mono text-[11px] text-white">
            Before
          </span>
        ) : null}
        <span className="absolute top-3 right-3 z-20 flex items-center gap-2">
          {computing ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-2xl border bg-background px-3 py-1 text-xs font-medium whitespace-nowrap text-brand shadow-sm"
            >
              <LoaderCircleIcon className="size-3.5 animate-spin" />
              {status ?? 'Updating'}
            </span>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            aria-pressed={before}
            disabled={!changed}
            title="Hold to see the photo before the recipe"
            onPointerDown={(event) => {
              event.preventDefault();
              setHolding(true);
            }}
            onKeyDown={(event) => {
              if (!hold(event)) return;
              event.preventDefault();
              setHolding(true);
            }}
            onKeyUp={(event) => {
              if (event.key === ' ' || event.key === 'Enter') setHolding(false);
            }}
            onBlur={() => setHolding(false)}
            onContextMenu={(event) => event.preventDefault()}
            className={cn(
              'touch-none rounded-full bg-background shadow-sm whitespace-nowrap select-none',
              before && 'bg-brand/10 text-brand',
            )}
          >
            <SplitSquareHorizontalIcon />
            Hold to compare
          </Button>
        </span>
      </ImageStage>
    </section>
  );
}
