'use client';

import { BookmarkPlusIcon } from 'lucide-react';

import type { Photo } from '../../../entities/photo';
import { IconButton } from '../../../shared/ui/icon-button';

import { presetStepsOf } from '../lib/apply';
import { usePresetStore } from '../model/store';

/** Opens the save dialog for the photo's layers. */
export function SavePresetButton({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const steps = presetStepsOf(photo);
  return (
    <IconButton
      label="Save as recipe"
      icon={<BookmarkPlusIcon />}
      disabled={!steps.length}
      className={className}
      onClick={() => usePresetStore.getState().openSave(steps)}
    />
  );
}
