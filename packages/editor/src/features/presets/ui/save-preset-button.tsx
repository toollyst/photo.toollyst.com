'use client';

import { IconButton } from '@photo/ui-fields';
import { BookmarkPlusIcon } from 'lucide-react';
import { type Photo, recipeSteps } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';

import { usePresetStore } from '../model/store';

/** Opens the save dialog for the photo's layers. */
export function SavePresetButton({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const steps = recipeSteps(photo);
  return (
    <IconButton
      label={t('Save as recipe')}
      icon={<BookmarkPlusIcon />}
      disabled={!steps.length}
      className={className}
      onClick={() => usePresetStore.getState().openSave(steps)}
    />
  );
}
