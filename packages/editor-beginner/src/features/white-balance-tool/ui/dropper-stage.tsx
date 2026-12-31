'use client';

import { heldFor } from '@photo/doc';
import {
  isRawPhoto,
  pickWhiteBalance,
  putDown,
  type ToolStageProps,
  useOwnPicture,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { useState } from 'react';

import { inside, type Place } from '../../../shared/lib/stage/stage-places';
import { showColumnForLayer } from '../../../shared/model/column';
import { triedHeld } from '../../../shared/model/tools/held';
import { Dropper } from '../../../shared/ui/color/dropper';

/** The white balance dropper over the photo: where it is let go the photo is made gray. */
export function DropperStage({ photoId }: ToolStageProps) {
  const t = useT();
  const picture = useOwnPicture(photoId);
  const [busy, setBusy] = useState(false);

  const pick = async (place: Place) => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) return;
    if (heldFor(photo, ['temperature', 'tint'], isRawPhoto(photoId)).length) {
      // The photo's values say why, and turn it back on.
      showColumnForLayer();
      triedHeld();
      putDown(photoId);
      return;
    }
    setBusy(true);
    try {
      const outcome = await pickWhiteBalance(photoId, {
        x: inside(place.x),
        y: inside(place.y),
      });
      // Refused, it stays in hand for another place.
      if (outcome.done || outcome.problem.problem === 'nothing') {
        putDown(photoId);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dropper
      picture={picture}
      label={t('Pick what should be gray')}
      busy={busy}
      onPick={pick}
    />
  );
}
