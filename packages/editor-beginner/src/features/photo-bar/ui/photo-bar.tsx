'use client';

import { cn, type Photo, toolOf, useHeldTool, useT } from '@photo/editor';
import {
  CropIcon,
  EraserIcon,
  ScissorsIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import {
  isPhotoLayer,
  pressTool,
  toggleAdjust,
  toggleCutting,
} from '../../../shared/lib/photo-layers';
import { useBeginner } from '../../../shared/model/beginner';
import { BarChip, GLASS, GlassBar } from '../../../shared/ui/glass';
import { CutOut } from './cut-out';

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
          {cutting ? <CutOut photo={photo} /> : null}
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
