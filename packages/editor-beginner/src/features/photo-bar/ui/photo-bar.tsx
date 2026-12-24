'use client';

import {
  cn,
  type Photo,
  toolOf,
  useHeldTool,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { HelpTip } from '@photo/ui-fields';
import {
  CropIcon,
  EraserIcon,
  ScissorsIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import {
  ensurePhotoStep,
  isPhotoLayer,
  PHOTO_LAYERS,
  pressTool,
  toggleAdjust,
  toggleCutting,
} from '../../../shared/lib/photo-layers';
import { useBeginner } from '../../../shared/model/beginner';
import { BarChip, GLASS, GlassBar } from '../../../shared/ui/glass';

function CutoutPanel({ photo }: { photo: Photo }) {
  const t = useT();
  const cut = photo.steps.find((step) => step.toolId === PHOTO_LAYERS.cutout);
  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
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

/**
 * The photo's own bar: light and color, and crop open the dock's
 * popovers; cutting out the person and erasing open their panel under the
 * chips.
 */
function PhotoBar({ photo }: { photo: Photo }) {
  const t = useT();
  const cutting = useBeginner((s) => s.cutting);
  const held = toolOf(useHeldTool(photo.id));
  const erase = toolOf('erase');
  const Options =
    held?.kind === 'held' && held.id === erase?.id ? held.Options : undefined;

  return (
    <div className="flex flex-col items-center gap-2">
      <GlassBar label={t('Photo')}>
        <BarChip onClick={() => toggleAdjust(photo.id)}>
          <SlidersHorizontalIcon />
          {t('Adjust')}
        </BarChip>
        <BarChip onClick={() => pressTool(photo.id, 'crop')}>
          <CropIcon />
          {t('Crop')}
        </BarChip>
        <BarChip pressed={cutting} onClick={() => toggleCutting(photo.id)}>
          <ScissorsIcon />
          {t('Cut out')}
        </BarChip>
        <BarChip
          pressed={!!Options}
          onClick={() => pressTool(photo.id, 'erase')}
        >
          <EraserIcon />
          {t('Erase')}
        </BarChip>
      </GlassBar>
      {cutting || Options ? (
        <section
          aria-label={cutting ? t('Cut out') : t('Erase')}
          className={cn(GLASS, 'w-80 rounded-xl p-4 text-foreground')}
        >
          {cutting ? <CutoutPanel photo={photo} /> : null}
          {Options ? <Options photoId={photo.id} /> : null}
        </section>
      ) : null}
    </div>
  );
}

/** The bar of the photo itself, and of the layers that belong to it. */
export const photoBar = defineLayerBar({
  id: 'photo',
  when: (step) => step === null || isPhotoLayer(step),
  Bar: ({ photo }) => <PhotoBar photo={photo} />,
});
