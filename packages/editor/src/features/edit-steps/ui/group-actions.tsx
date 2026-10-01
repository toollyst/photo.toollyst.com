'use client';

import { usePhotoStore } from '../../../entities/photo';

import { RowActions } from './row-actions';

type GroupActionsProps = {
  photoId: string;
  groupId: string;
  name: string;
  enabled: boolean;
  locked: boolean;
};

/** Bypass and remove, at the end of a preset row. Moving is by dragging. */
export function GroupActions({
  photoId,
  groupId,
  name,
  enabled,
  locked,
}: GroupActionsProps) {
  const { toggleGroup, removeGroup, toggleLock } = usePhotoStore.getState();
  return (
    <RowActions
      name={name}
      enabled={enabled}
      locked={locked}
      onLock={() => toggleLock(photoId, { groupId })}
      onToggle={() => toggleGroup(photoId, groupId)}
      onRemove={() => removeGroup(photoId, groupId)}
    />
  );
}
