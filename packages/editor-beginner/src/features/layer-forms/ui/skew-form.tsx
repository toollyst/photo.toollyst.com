'use client';

import { placedBox, selectedThing } from '@photo/doc';
import { msg, type Photo, useT } from '@photo/editor';
import { useId } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { ValueLine } from '../../../shared/ui/px-slider';

type Skew = { x: number; y: number };

/** As far as a slant can be typed, degrees. */
const MOST = 80;

const ways = [
  { way: 'x', name: msg('Sideways') },
  { way: 'y', name: msg('Up and down') },
] as const;

/** How far a layer is slanted, each way in degrees: 0 is upright. */
function SkewForm({
  value,
  onChange,
}: {
  photo: Photo;
  value: Skew;
  onChange: (value: Skew) => void;
}) {
  const t = useT();
  const id = useId();
  return (
    <div className="grid grid-cols-1 gap-1.5">
      {ways.map(({ way, name }) => (
        <ValueLine
          key={way}
          id={`${id}-${way}`}
          name={t(name)}
          unit="°"
          value={value[way]}
          least={-MOST}
          most={MOST}
          both
          toSlider={(at) => at / 60}
          fromSlider={(at) => Math.round(at * 60)}
          onChange={(next) => onChange({ ...value, [way]: next })}
        />
      ))}
    </div>
  );
}

export const skewForm = featureForm<'skew', Skew>({
  id: 'skew',
  // As it is slanted now.
  start: (photo) => {
    const thing = selectedThing(photo);
    const box = thing && placedBox(thing)?.box;
    return { x: box?.skewX ?? 0, y: box?.skewY ?? 0 };
  },
  Form: SkewForm,
});
