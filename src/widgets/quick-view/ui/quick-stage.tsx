'use client';

import { LoaderCircleIcon, SplitSquareHorizontalIcon } from 'lucide-react';
import { useState } from 'react';

import { outputOf, usePhotoStore } from '@/src/entities/photo';
import { ImageStage } from '@/src/features/compare-view';
import { quickGroupOf } from '@/src/features/presets';
import { cn } from '@/src/shared/lib/utils';
import { Button } from '@/src/shared/ui/shadcn/button';

/** Quick view's picture: the active photo as it will save, next to the original. */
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
  const [comparing, setComparing] = useState(false);
  if (!photo) return null;
  const output = outputOf(photo, results);
  const recipe = quickGroupOf(photo)?.name;
  const changed = photo.steps.length > 0;

  return (
    <section
      aria-label="Photo"
      className={cn('relative flex min-h-0 flex-1 flex-col', className)}
    >
      <ImageStage
        image={{
          width: output.width,
          height: output.height,
          url: output.url,
          thumbUrl: output.thumbUrl,
        }}
        compareWith={
          changed
            ? {
                width: photo.source.width,
                height: photo.source.height,
                url: photo.source.url,
                thumbUrl: photo.source.thumbUrl,
              }
            : null
        }
        comparing={comparing && changed}
        labels={{ before: 'Original', after: recipe ?? 'Edited' }}
        alt={`${photo.name}, ${recipe ?? (changed ? 'edited' : 'original')}`}
      >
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
            aria-pressed={comparing && changed}
            disabled={!changed}
            onClick={() => setComparing((value) => !value)}
            className={cn(
              'rounded-full bg-background shadow-sm whitespace-nowrap',
              comparing && changed && 'bg-brand/10 text-brand',
            )}
          >
            <SplitSquareHorizontalIcon />
            Compare
          </Button>
        </span>
      </ImageStage>
    </section>
  );
}
