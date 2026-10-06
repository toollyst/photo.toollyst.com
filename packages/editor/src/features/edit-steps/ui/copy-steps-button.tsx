'use client';

import { fieldSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { toast } from '@photo/ui/components/toast';
import { IconButton } from '@photo/ui-fields';
import { CopyIcon } from 'lucide-react';
import { type Photo, usePhotoStore } from '../../../entities/photo';
import { translate, useT } from '../../../shared/i18n';

/** Tools that combine photos (collages) stay with the photo they belong to. */
function combines(toolId: string): boolean {
  const tool = getTool(toolId);
  return (
    !!tool &&
    Object.keys(tool.fields).some(
      (key) => fieldSpec(tool, key).type === 'photos',
    )
  );
}

export function copyStepsToAll(photo: Photo) {
  const { order, copySteps, undo } = usePhotoStore.getState();
  const copied = copySteps(photo.id, order);
  if (!copied.length) return;
  const kept = photo.steps.some((step) => combines(step.toolId));
  toast.add({
    type: 'success',
    title:
      copied.length === 1
        ? translate('Layers copied to 1 photo')
        : translate('Layers copied to {count} photos', {
            count: copied.length,
          }),
    description: kept
      ? translate('Layers that combine photos stay with this one.')
      : translate('Each photo can still be changed on its own.'),
    actionProps: {
      children: translate('Undo'),
      onClick: () => {
        for (const photoId of copied) undo(photoId);
      },
    },
  });
}

/** Gives every other open photo these layers, for batch work. Shown once there is another photo. */
export function CopyStepsButton({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const others = usePhotoStore((s) => s.order.length - 1);
  if (others < 1) return null;
  return (
    <IconButton
      label={t('Use these layers on all photos')}
      icon={<CopyIcon />}
      disabled={!photo.steps.length}
      className={className}
      onClick={() => copyStepsToAll(photo)}
    />
  );
}
