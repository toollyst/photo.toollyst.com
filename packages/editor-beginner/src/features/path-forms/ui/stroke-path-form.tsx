'use client';

import { layerFrame, type Photo, pressFeature, useT } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { useId } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { usePaint } from '../../../shared/model/tools/paint';
import { PaintColors } from '../../../shared/ui/color/paint-colors';
import { ValueLine } from '../../../shared/ui/px-slider';

type StrokePathPick = {
  /** The brush, in pixels of the photo. */
  px: number;
  soft: number;
  /** Thin at both ends, as a pen pressed. */
  thin: boolean;
};

const shorterOf = (photo: Photo) => {
  const { width, height } = layerFrame(photo);
  return Math.min(width, height);
};

const FINER = 2;

/** Stroke path: the brush drawn along the outline, in the brush's color. */
function StrokePathForm({
  photo,
  value,
  onChange,
}: {
  photo: Photo;
  value: StrokePathPick;
  onChange: (value: StrokePathPick) => void;
}) {
  const t = useT();
  const id = useId();
  const most = Math.max(10, Math.round(shorterOf(photo) / 5));
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <div className="flex flex-wrap items-center gap-y-1.5">
        <PaintColors photoId={photo.id} label={t('Brush color')} />
      </div>
      <ValueLine
        id={`${id}-size`}
        name={t('Brush size')}
        unit="px"
        value={value.px}
        least={1}
        most={shorterOf(photo)}
        toSlider={(at) => (at / most) ** (1 / FINER)}
        fromSlider={(at) => Math.max(1, Math.round(at ** FINER * most))}
        onChange={(px) => onChange({ ...value, px })}
      />
      <ValueLine
        id={`${id}-soft`}
        name={t('Soft edge')}
        unit="%"
        value={value.soft}
        least={0}
        most={100}
        toSlider={(at) => at / 100}
        fromSlider={(at) => Math.round(at * 100)}
        onChange={(soft) => onChange({ ...value, soft })}
      />
      <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={`${id}-thin`}
          className="flex-1 text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Thin at both ends')}
        </label>
        <Switch
          id={`${id}-thin`}
          checked={value.thin}
          onCheckedChange={(thin) => onChange({ ...value, thin })}
        />
      </div>
    </div>
  );
}

export const strokePathForm = featureForm<'stroke-path', StrokePathPick>({
  id: 'stroke-path',
  start: (photo) => ({
    px: Math.max(2, Math.round(shorterOf(photo) / 100)),
    soft: 0,
    thin: false,
  }),
  Form: StrokePathForm,
  run: (photo, { px, soft, thin }) =>
    pressFeature(photo.id, 'stroke-path', {
      color: usePaint.getState().color,
      size: (100 * px) / shorterOf(photo),
      soft,
      simulatePressure: thin,
    }),
});
