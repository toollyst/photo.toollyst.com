'use client';

import {
  layerFringe,
  type Photo,
  setLayerFringe,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { useId } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { pressName } from '../../../shared/model/value-press';
import { ValueLine } from '../../../shared/ui/px-slider';

/** How much of its old background's color the selected layer's mask takes from its edge. */
function FringeScreen({ photo: { id } }: { photo: Photo }) {
  const t = useT();
  const name = useId();
  const amount = usePhotoStore((s) => {
    const photo = s.photos[id];
    return photo ? layerFringe(photo) : null;
  });
  return (
    <ValueLine
      id={name}
      name={t('Color fringe')}
      value={amount ?? 0}
      unit="%"
      least={0}
      most={100}
      toSlider={(value) => value / 100}
      fromSlider={(at) => Math.round(at * 100)}
      disabled={amount === null}
      onChange={(value) => setLayerFringe(id, value, pressName())}
    />
  );
}

export const fringeScreen: FeatureScreen = {
  id: 'decontaminate',
  Screen: FringeScreen,
};
