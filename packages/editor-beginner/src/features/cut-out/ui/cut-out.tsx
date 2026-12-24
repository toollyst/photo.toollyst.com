'use client';

import { ownStep } from '@photo/doc';
import { type Photo, usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { HelpTip } from '@photo/ui-fields';
import { ScissorsIcon } from 'lucide-react';

import {
  ensurePhotoStep,
  PHOTO_LAYERS,
} from '../../../shared/lib/photo-layers';

/** Keeps the person of the photo alone, or brings the background back. */
export function CutOut({ photo }: { photo: Photo }) {
  const t = useT();
  const cut = ownStep(photo, PHOTO_LAYERS.cutout);
  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        className="pointer-coarse:h-11"
        variant={cut ? 'secondary' : 'default'}
        onClick={() => {
          if (cut) {
            usePhotoStore
              .getState()
              .removeStep(photo.id, photo.steps.indexOf(cut));
          } else {
            ensurePhotoStep(photo.id, PHOTO_LAYERS.cutout);
          }
        }}
      >
        <ScissorsIcon />
        {cut ? t('Bring the background back') : t('Cut out the person')}
      </Button>
      <HelpTip label={t('What Cut out does')}>
        <p className="m-0">
          {t('Keeps the person and clears the background.')}
        </p>
      </HelpTip>
    </div>
  );
}
