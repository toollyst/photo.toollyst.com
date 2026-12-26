'use client';

import { LENS_TOOL, ownStep, type Step } from '@photo/doc';
import { type Photo, usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { StraightenButtons } from '../../../shared/ui/straighten-buttons';

/** Whether a Lens correction has an Upright of before on: measured each time it is drawn. */
const isMeasured = ({ values }: Step) => (values.upright ?? 'off') !== 'off';

/**
 * What straightens the photo by a Lens correction: its buttons write the
 * sliders under them. One that a work of before still measures says so, and
 * is turned off, or into sliders by any of the buttons.
 */
function LensPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-2">
      <StraightenButtons
        photoId={photo.id}
        lens={step.id}
        ways={['auto', 'level', 'vertical', 'full']}
        draws={ownStep(photo, LENS_TOOL)?.id === step.id}
      />
      {isMeasured(step) ? (
        <div className="grid grid-cols-1 gap-2 rounded-lg bg-foreground/5 p-2.5">
          <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {t(
              'Straightened the way it was before, which no slider shows. Press a button above for sliders you can move.',
            )}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              usePhotoStore.getState().updateStepValues(photo.id, step.id, {
                ...step.values,
                upright: 'off',
              })
            }
            className="h-7 justify-self-start px-2.5 text-xs pointer-coarse:h-11"
          >
            {t('Turn off')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export const lensPart: OwnPart = {
  id: 'lens',
  when: (step) => step.toolId === LENS_TOOL,
  Part: LensPart,
  omit: ['upright', 'guides'],
};
