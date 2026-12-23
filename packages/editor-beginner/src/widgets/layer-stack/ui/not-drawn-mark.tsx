'use client';

import { cn, retryNotDrawn, usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { RotateCwIcon, TriangleAlertIcon } from 'lucide-react';

import type { StackRow } from '../lib/stack-rows';

/** The mark on a layer's thumbnail when it isn't in the picture. */
export function NotDrawnBadge({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-4 place-items-center rounded-full bg-background text-warning shadow-xs',
        className,
      )}
    >
      <TriangleAlertIcon className="size-3" />
    </span>
  );
}

/** Why a layer isn't in the picture, and Try again. */
export function NotDrawnReason({
  photoId,
  why,
}: {
  photoId: string;
  why: readonly string[];
}) {
  const t = useT();
  const computing = usePhotoStore((s) => !!s.computing[photoId]);
  return (
    <div className="grid grid-cols-1 gap-3 text-(length:--text-ui)">
      <div className="grid grid-cols-1 gap-1">
        <p className="font-medium text-foreground">
          {t('This layer couldn’t be drawn')}
        </p>
        {why.map((each) => (
          <p
            key={each}
            className="text-muted-foreground [overflow-wrap:anywhere]"
          >
            {t(each)}
          </p>
        ))}
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={computing}
        onClick={() => retryNotDrawn(photoId)}
        className="justify-self-start pointer-coarse:h-11"
      >
        <RotateCwIcon />
        {t('Try again')}
      </Button>
    </div>
  );
}

/**
 * The mark as a button over the corner of the row's thumbnail (`className`
 * places it): why the layer isn't in the picture, and Try again. Out of the
 * row's flow, so nothing moves when a layer fails or is drawn again.
 */
export function NotDrawnMark({
  photoId,
  row,
  onOpen,
  className,
}: {
  photoId: string;
  row: StackRow;
  /** Its row is picked too: on a finger's screen the mark covers the thumbnail. */
  onOpen: () => void;
  className?: string;
}) {
  const t = useT();
  if (!row.failed) return null;
  return (
    <Popover onOpenChange={(open) => open && onOpen()}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={t('{layer} couldn’t be drawn: see why', {
              layer: t(row.name),
            })}
            className={cn(
              'absolute grid size-6 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring',
              // 44 px for a finger, the mark still in the thumbnail's corner.
              'pointer-coarse:size-11 pointer-coarse:place-items-end pointer-coarse:rounded-none pointer-coarse:p-1',
              className,
            )}
          />
        }
      >
        <NotDrawnBadge />
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        aria-label={t('This layer couldn’t be drawn')}
        className="w-64 rounded-2xl"
      >
        <NotDrawnReason photoId={photoId} why={row.failed} />
      </PopoverContent>
    </Popover>
  );
}
