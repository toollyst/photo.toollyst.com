'use client';

import type { StrokeLocation } from '@photo/doc';
import {
  layerFrame,
  msg,
  type Photo,
  pressFeature,
  translate,
  useT,
} from '@photo/editor';
import { useId } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { sayDone } from '../../../shared/model/tools/area-work';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ColorPick } from './fill-values';

type StrokePick = { width: number; color: string; location: StrokeLocation };

const WHERE: { location: StrokeLocation; name: string }[] = [
  { location: 'inside', name: msg('Inside') },
  { location: 'center', name: msg('Center') },
  { location: 'outside', name: msg('Outside') },
];

const shorterOf = (photo: Photo) => {
  const { width, height } = layerFrame(photo);
  return Math.min(width, height);
};

/** How the slider goes: finer the thinner the line. */
const FINER = 2;

/** Stroke: how wide a line, on which side of the edge, in what color. */
function StrokeForm({
  photo,
  value,
  onChange,
}: {
  photo: Photo;
  value: StrokePick;
  onChange: (value: StrokePick) => void;
}) {
  const t = useT();
  const id = useId();
  const most = Math.max(10, Math.round(shorterOf(photo) / 10));
  return (
    <div className="grid grid-cols-1 gap-3">
      <ValueLine
        id={id}
        name={t('Width', undefined, 'stroke')}
        value={value.width}
        unit="px"
        least={1}
        most={most}
        toSlider={(px) => (px / most) ** (1 / FINER)}
        fromSlider={(at) => Math.max(1, Math.round(at ** FINER * most))}
        onChange={(width) => onChange({ ...value, width })}
      />
      <div
        role="toolbar"
        aria-label={t('Where the line goes')}
        className="flex gap-1"
      >
        {WHERE.map(({ location, name }) => (
          <BarChip
            key={location}
            data-stroke={location}
            pressed={location === value.location}
            onClick={() => onChange({ ...value, location })}
          >
            {t(name)}
          </BarChip>
        ))}
      </div>
      <ColorPick
        photo={photo}
        value={value.color}
        onChange={(color) => onChange({ ...value, color })}
      />
    </div>
  );
}

export const strokeForm = featureForm<'stroke-area', StrokePick>({
  id: 'stroke-area',
  start: (photo) => ({
    // Seen as well on any size of photo.
    width: Math.max(2, Math.round(shorterOf(photo) / 200)),
    color: '#ffffff',
    location: 'center',
  }),
  Form: StrokeForm,
  run: async (photo, value) => {
    const done = await pressFeature(photo.id, 'stroke-area', value);
    if (done) sayDone(translate('Drew a line along the selection’s edge.'));
    return done;
  },
});
