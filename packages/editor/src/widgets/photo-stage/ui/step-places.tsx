'use client';

import { editStepProps } from '@photo/doc';
import type { Size } from '@photo/engine';

import { type StepPlace, usePhotoStore } from '../../../entities/photo';
import { PlaceHandles } from '../../../features/canvas-handles';
import { useStageView } from '../../../features/compare-view';

/** What a step's values draw on the photo (`stepPlaces`), dragged there: each drag one undo. */
export function StepPlaces({
  photoId,
  stepId,
  places,
  image,
}: {
  photoId: string;
  stepId: string;
  places: readonly StepPlace[];
  /** The picture as shown, in pixels. */
  image: Size;
}) {
  const view = useStageView((s) => s.views[photoId]);
  return (
    <PlaceHandles
      places={places}
      stepId={stepId}
      image={image}
      view={view}
      onChange={(values, once) =>
        usePhotoStore.getState().edit(photoId, (photo) => {
          const edit = editStepProps(photo, stepId, values);
          return edit && once ? { ...edit, key: undefined } : edit;
        })
      }
    />
  );
}
