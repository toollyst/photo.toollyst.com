'use client';

import { ownStep } from '@photo/doc';
import { type Photo, usePhotoStore, useT, withThing } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { HelpTip, IconButton } from '@photo/ui-fields';
import { BrushIcon, ScissorsIcon } from 'lucide-react';

import {
  ensurePhotoStep,
  PHOTO_LAYERS,
} from '../../../shared/lib/photo-layers';
import { ThingCard } from '../../../shared/ui/thing-card';

/**
 * Keeps the subject of the photo alone, or brings the background back. The
 * model that finds it is asked for first, under the button. Cut out, what it
 * left out or kept too much of is painted (`onPaint`).
 */
export function CutOut({
  photo,
  onPaint,
}: {
  photo: Photo;
  onPaint: (cutoutId: string) => void;
}) {
  const t = useT();
  const cut = ownStep(photo, PHOTO_LAYERS.cutout);
  return (
    <>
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
              void withThing(photo.id, 'cut-out', () =>
                ensurePhotoStep(photo.id, PHOTO_LAYERS.cutout),
              );
            }
          }}
        >
          <ScissorsIcon />
          {cut ? t('Bring the background back') : t('Cut out the subject')}
        </Button>
        {cut ? (
          <IconButton
            label={t('Touch up what was cut out')}
            data-paint-cutout
            onClick={() => onPaint(cut.id)}
            icon={<BrushIcon className="size-4" />}
            className="size-8 pointer-coarse:size-11"
          />
        ) : (
          <HelpTip label={t('What Cut out does')}>
            <p className="m-0">
              {t(
                'Keeps the subject, a person, an animal or a thing, and clears the background.',
              )}
            </p>
          </HelpTip>
        )}
      </div>
      <ThingCard
        photoId={photo.id}
        things={['cut-out']}
        className="basis-full"
      />
    </>
  );
}
