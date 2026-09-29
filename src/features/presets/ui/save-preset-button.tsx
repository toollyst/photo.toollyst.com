'use client';

import { BookmarkPlusIcon } from 'lucide-react';

import type { Photo } from '@/src/entities/photo';
import { cn } from '@/src/shared/lib/utils';

import { presetStepsOf } from '../lib/apply';
import { usePresetStore } from '../model/store';

/** Opens the save dialog for the photo's steps. Takes its room even when hidden, so nothing moves. */
export function SavePresetButton({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const steps = presetStepsOf(photo);
  return (
    <button
      type="button"
      disabled={!steps.length}
      onClick={() => usePresetStore.getState().openSave(steps)}
      className={cn(
        'flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed text-xs font-medium text-muted-foreground transition-colors outline-none hover:border-brand/50 hover:bg-brand/5 hover:text-brand focus-visible:ring-2 focus-visible:ring-ring/40 disabled:invisible',
        className,
      )}
    >
      <BookmarkPlusIcon className="size-3.5" />
      Save steps as preset
    </button>
  );
}
