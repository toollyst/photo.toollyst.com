'use client';

import { usePhotoStore } from '../../../entities/photo';

import { RowActions } from './row-actions';

type StepActionsProps = {
  photoId: string;
  index: number;
  name: string;
  enabled: boolean;
  stepId: string;
  locked: boolean;
};

/** Bypass and remove, at the end of a step row. Moving is by dragging. */
export function StepActions({
  photoId,
  index,
  name,
  enabled,
  stepId,
  locked,
}: StepActionsProps) {
  const { toggleStep, removeStep, toggleLock } = usePhotoStore.getState();
  return (
    <RowActions
      name={name}
      enabled={enabled}
      locked={locked}
      onLock={() => toggleLock(photoId, { stepId })}
      onToggle={() => toggleStep(photoId, index)}
      onRemove={() => removeStep(photoId, index)}
    />
  );
}
