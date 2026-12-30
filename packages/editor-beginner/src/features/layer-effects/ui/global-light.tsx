'use client';

import { type GlobalLight, globalLightOf, litEffects } from '@photo/doc';
import { msg, type Photo, useT } from '@photo/editor';
import { useId } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { ValueLine } from '../../../shared/ui/px-slider';

const PARTS = [
  { part: 'angle', name: msg('Angle'), least: -180, most: 180 },
  { part: 'altitude', name: msg('Altitude'), least: 0, most: 90 },
] as const;

/** Where the light all the effects share comes from, and how many there are. */
function GlobalLightForm({
  photo,
  value,
  onChange,
}: {
  photo: Photo;
  value: GlobalLight;
  onChange: (value: GlobalLight) => void;
}) {
  const t = useT();
  const id = useId();
  const count = litEffects(photo);
  return (
    <div className="grid grid-cols-1 gap-1.5">
      {PARTS.map(({ part, name, least, most }) => (
        <ValueLine
          key={part}
          id={`${id}-${part}`}
          name={t(name)}
          unit="°"
          value={value[part]}
          least={least}
          most={most}
          both={least < 0}
          toSlider={(at) => at / most}
          fromSlider={(at) => Math.round(at * most)}
          onChange={(next) => onChange({ ...value, [part]: next })}
        />
      ))}
      <p className="text-2xs text-muted-foreground [overflow-wrap:anywhere]">
        {count
          ? t('Effects that use it: {count}', { count })
          : t('No effect uses it yet.')}
      </p>
    </div>
  );
}

export const globalLightForm = featureForm<'global-light', GlobalLight>({
  id: 'global-light',
  start: globalLightOf,
  Form: GlobalLightForm,
});
