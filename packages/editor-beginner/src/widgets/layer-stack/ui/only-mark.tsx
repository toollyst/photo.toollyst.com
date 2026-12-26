'use client';

import { cn, type Photo, useT } from '@photo/editor';
import { CornerDownRightIcon } from 'lucide-react';

import { onlyOf, onlyWords } from '../../../features/only-below';
import type { StackRow } from '../lib/stack-rows';

/** Says that a row's layer is for the one under it only: under its picture's corner, where nothing else is. */
export function OnlyMark({ photo, row }: { photo: Photo; row: StackRow }) {
  const t = useT();
  const only = row.select.kind === 'source' ? null : onlyOf(photo, row.key);
  if (!only?.on) return null;
  const said = onlyWords(only, t);
  return (
    <span
      role="img"
      aria-label={said}
      title={said}
      data-only-mark={only.how}
      className={cn(
        'absolute start-0 bottom-0 grid size-3.5 place-items-center rounded-sm bg-sidebar text-muted-foreground ring-1 ring-border',
      )}
    >
      <CornerDownRightIcon aria-hidden="true" className="size-2.5" />
    </span>
  );
}
