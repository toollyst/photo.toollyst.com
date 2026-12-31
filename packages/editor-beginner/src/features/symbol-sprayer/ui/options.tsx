'use client';

import { type Photo, usePhotoStore, useT } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { useId } from 'react';

import { useFrame } from '../../../shared/lib/use/use-frame';
import { ColorPicks } from '../../../shared/ui/color/paint-colors';
import { BrushSizeLine, BrushSizeRow } from '../../../shared/ui/px-brush-size';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says, Ways } from '../../../shared/ui/ways';
import { sprayedName, sprayOn } from '../model/run';
import { SPRAY_WAYS, SPRAYER, setSpray, useSpray } from '../model/spray';

const SprayWays = () => (
  <Ways
    ways={SPRAY_WAYS}
    now={useSpray((s) => s.way)}
    onPick={(way) => setSpray({ way })}
  />
);

/** A value of its own, over a straight slider. */
function Value({
  name,
  unit,
  value,
  least,
  most,
  onChange,
}: {
  name: string;
  unit?: string;
  value: number;
  least: number;
  most: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <ValueLine
      id={id}
      name={name}
      unit={unit}
      value={value}
      least={least}
      most={most}
      toSlider={(at) => (at - least) / (most - least)}
      fromSlider={(at) => Math.round(least + at * (most - least))}
      onChange={onChange}
    />
  );
}

/** What is sprayed now, or what is needed first. */
function On({ photo }: { photo: Photo }) {
  const t = useT();
  const way = useSpray((s) => s.way);
  const on = sprayOn(photo);
  const name = on && sprayedName(photo, on);
  return (
    <Says>
      {!on || !name
        ? t('Select a layer first: what is on it is sprayed.')
        : way !== 'spray' && !on.set
          ? t('Spray copies first, then change them.')
          : t('Sprays “{name}”: change it and every copy changes.', {
              name: t(name),
            })}
    </Says>
  );
}

/** The sprayer's options: what a stroke does, how wide, and how the copies differ. */
export function SprayOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const frame = useFrame(photoId);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const spray = useSpray();
  const { way } = spray;
  const says = SPRAY_WAYS.find((each) => each.way === way)?.says ?? '';
  return (
    <div className="grid grid-cols-1 gap-3">
      {photo ? <On photo={photo} /> : null}
      <div
        role="toolbar"
        aria-label={t('What a stroke does')}
        className="flex flex-wrap gap-1"
      >
        <SprayWays />
      </div>
      <Says>{t(says)}</Says>
      <BrushSizeLine frame={frame} tool={SPRAYER} />
      {way === 'spray' ? (
        <>
          <Value
            name={t('How many')}
            value={spray.density}
            least={1}
            most={10}
            onChange={(density) => setSpray({ density })}
          />
          <Value
            name={t('Copy size')}
            unit="%"
            value={spray.scale}
            least={5}
            most={300}
            onChange={(scale) => setSpray({ scale })}
          />
          <Value
            name={t('Sizes differ')}
            unit="%"
            value={spray.sizeVary}
            least={0}
            most={100}
            onChange={(sizeVary) => setSpray({ sizeVary })}
          />
          <Value
            name={t('Turns differ')}
            unit="°"
            value={spray.turnVary}
            least={0}
            most={180}
            onChange={(turnVary) => setSpray({ turnVary })}
          />
          <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
            <label
              htmlFor={`${id}-along`}
              className="text-(length:--text-ui) whitespace-nowrap"
            >
              {t('Turn with the stroke')}
            </label>
            <Switch
              id={`${id}-along`}
              checked={spray.along}
              onCheckedChange={(along) => setSpray({ along })}
            />
          </div>
        </>
      ) : way === 'remove' ? null : (
        <Value
          name={t('Strength', undefined, 'brush')}
          value={spray.strength}
          least={1}
          most={10}
          onChange={(strength) => setSpray({ strength })}
        />
      )}
      {way === 'stain' ? (
        <div className="flex flex-wrap items-center gap-y-1.5">
          <ColorPicks
            photoId={photoId}
            label={t('Tint color')}
            color={spray.color}
            onPick={(color) => setSpray({ color })}
          />
        </div>
      ) : null}
    </div>
  );
}

/** The ways and the brush's size, in a phone's row. */
export function SprayRow({ photoId }: { photoId: string }) {
  const frame = useFrame(photoId);
  return (
    <>
      <SprayWays />
      <BrushSizeRow frame={frame} tool={SPRAYER} />
    </>
  );
}
