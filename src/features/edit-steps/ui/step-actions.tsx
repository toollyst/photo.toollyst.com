'use client';

import { usePhotoStore } from '@/src/entities/photo';

import { RowActions } from './row-actions';

type StepActionsProps = {
  photoId: string;
  index: number;
  name: string;
  enabled: boolean;
};

/** Bypass and remove, at the end of a step row. Moving is by dragging. */
export function StepActions({
  photoId,
  index,
  name,
  enabled,
}: StepActionsProps) {
  const { toggleStep, removeStep } = usePhotoStore.getState();
  return (
    <RowActions
      name={name}
      enabled={enabled}
      onToggle={() => toggleStep(photoId, index)}
      onRemove={() => removeStep(photoId, index)}
    />
  );
}
