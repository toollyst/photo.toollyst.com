'use client';

import {
  layerFrame,
  msg,
  offsetOutlines,
  type Photo,
  pressFeature,
  useT,
} from '@photo/editor';
import type { OffsetJoin } from '@photo/engine';
import { useCallback, useId } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { CORNERS, Picks } from '../../../shared/ui/outline-part';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';
import { useMade } from '../model/use-made';

/** How far in pixels of the photo: less than 0 shrinks. */
type OffsetPick = { px: number; join: OffsetJoin };

const shorterOf = (photo: Photo) => {
  const { width, height } = layerFrame(photo);
  return Math.min(width, height);
};

const settingsOf = (short: number, { px, join }: OffsetPick) => ({
  distance: (100 * px) / short,
  join,
});

/** How the slider goes: finer the nearer the edge. */
const FINER = 2;

/** Offset path: how far out or in, and how its corners turn; what comes of it is outlined on the photo. */
function OffsetForm({
  photo,
  value,
  onChange,
}: {
  photo: Photo;
  value: OffsetPick;
  onChange: (value: OffsetPick) => void;
}) {
  const t = useT();
  const id = useId();
  const short = shorterOf(photo);
  const most = Math.max(20, Math.round(short / 4));
  const { px, join } = value;
  const photoId = photo.id;
  const make = useCallback(
    (stepId: string) =>
      offsetOutlines(photoId, settingsOf(short, { px, join }), stepId),
    [photoId, short, px, join],
  );
  const made = useMade(photo, 'offset-path', make);
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <ValueLine
        id={`${id}-distance`}
        name={t('Distance')}
        unit="px"
        value={px}
        least={-short}
        most={short}
        both
        toSlider={(at) => Math.sign(at) * (Math.abs(at) / most) ** (1 / FINER)}
        fromSlider={(at) =>
          Math.round(Math.sign(at) * Math.abs(at) ** FINER * most)
        }
        onChange={(next) => onChange({ ...value, px: next })}
      />
      <Picks
        name={msg('Corners')}
        glyphs={CORNERS}
        value={join}
        onPick={(next) => onChange({ ...value, join: next as OffsetJoin })}
      />
      {made && !made.d && px ? (
        <Says>{t('Nothing would be left of the shapes')}</Says>
      ) : null}
    </div>
  );
}

export const offsetForm = featureForm<'offset-path', OffsetPick>({
  id: 'offset-path',
  start: (photo) => ({
    px: Math.max(2, Math.round(shorterOf(photo) / 50)),
    join: 'miter',
  }),
  Form: OffsetForm,
  run: (photo, value) =>
    pressFeature(photo.id, 'offset-path', settingsOf(shorterOf(photo), value)),
});
