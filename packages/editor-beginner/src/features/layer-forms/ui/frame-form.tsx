'use client';

import { frameOf, listedAs } from '@photo/doc';
import { type Photo, useT } from '@photo/editor';

import { featureForm } from '../../../shared/lib/feature-forms';
import { PhotoChoices } from '../../../shared/ui/photo-choices';
import { Says } from '../../../shared/ui/ways';

type Fill = { photoId?: string };

const isFrame = (photo: Photo) =>
  photo.selection.kind === 'step' &&
  !!frameOf(photo, listedAs(photo, photo.selection.stepId));

/** A shape as a frame: which photo fills it, or none yet. */
function FrameForm({
  photo,
  value,
  onChange,
}: {
  photo: Photo;
  value: Fill;
  onChange: (value: Fill) => void;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-3">
      <PhotoChoices
        photoId={photo.id}
        value={value.photoId}
        onPick={(photoId) =>
          onChange(photoId === value.photoId ? {} : { photoId })
        }
      />
      {value.photoId || isFrame(photo) ? null : (
        <Says>{t('With none, it is an empty frame to fill later.')}</Says>
      )}
    </div>
  );
}

export const frameForm = featureForm<'frame', Fill>({
  id: 'frame',
  start: () => ({}),
  Form: FrameForm,
});
