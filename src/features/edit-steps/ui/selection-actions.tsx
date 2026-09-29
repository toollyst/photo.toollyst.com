'use client';

import { type Photo, stepRows } from '@/src/entities/photo';

import { GroupActions } from './group-actions';
import { StepActions } from './step-actions';

/**
 * Actions for the selected step or preset, for the Steps window header. Rows
 * carry no buttons of their own, so their names keep the room to stay on one
 * line and nothing appears or moves on hover.
 */
export function SelectionActions({ photo }: { photo: Photo }) {
  const { selection } = photo;
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    const step = photo.steps[index];
    if (!step) return null;
    return (
      <StepActions
        key={step.id}
        photoId={photo.id}
        index={index}
        count={photo.steps.length}
        enabled={step.enabled}
      />
    );
  }
  if (selection.kind === 'group') {
    const rows = stepRows(photo);
    const r = rows.findIndex(
      (row) => row.kind === 'group' && row.group.id === selection.groupId,
    );
    const row = rows[r];
    if (row?.kind !== 'group') return null;
    return (
      <GroupActions
        key={row.group.id}
        photoId={photo.id}
        groupId={row.group.id}
        name={row.group.name}
        enabled={row.group.enabled}
        first={r === 0}
        last={r === rows.length - 1}
      />
    );
  }
  return null;
}
