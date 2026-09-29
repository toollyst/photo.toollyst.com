'use client';

import { usePhotoStore } from '@/src/entities/photo';

import { RowActions } from './row-actions';

type GroupActionsProps = {
  photoId: string;
  groupId: string;
  name: string;
  enabled: boolean;
};

/** Bypass and remove, at the end of a preset row. Moving is by dragging. */
export function GroupActions({
  photoId,
  groupId,
  name,
  enabled,
}: GroupActionsProps) {
  const { toggleGroup, removeGroup } = usePhotoStore.getState();
  return (
    <RowActions
      name={name}
      enabled={enabled}
      onToggle={() => toggleGroup(photoId, groupId)}
      onRemove={() => removeGroup(photoId, groupId)}
    />
  );
}
