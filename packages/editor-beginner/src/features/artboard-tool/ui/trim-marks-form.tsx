'use client';

import { type TrimMarks, trimMarksOf, trimMarksPath } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pressFeature,
  usePicked,
  useT,
} from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { useEffect, useId } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { lookAtMade, lookAway } from '../../../shared/model/made-look';
import { ValueLine } from '../../../shared/ui/px-slider';

const ID = 'trim-marks';

type Asked = Required<Omit<TrimMarks, 'color' | 'width'>>;

/** What they go round: what is picked, or all that is drawn. */
function idsOf({ id, selection }: Photo): string[] | undefined {
  const picked = usePicked.getState();
  if (picked.photoId === id && picked.ids.length > 1) return [...picked.ids];
  if (selection.kind === 'step') return [selection.stepId];
  return selection.kind === 'group' ? [selection.groupId] : undefined;
}

/** Where to cut, marked round what is selected: how long the marks are and how far off, and Japan's own. */
function TrimMarksForm({
  photo,
  value,
  onChange,
}: {
  photo: Photo;
  value: Asked;
  onChange: (value: Asked) => void;
}) {
  const t = useT();
  const id = useId();
  useEffect(() => {
    lookAtMade(photo.id, ID, async () => {
      const path = trimMarksPath(photo, layerFrame(photo), idsOf(photo), value);
      return path && [{ path, fillRule: 'nonzero' }];
    });
  }, [photo, value]);
  useEffect(() => lookAway, []);
  const { width, height } = layerFrame(photo);
  const most = Math.max(20, Math.round(Math.min(width, height) / 10));
  const line = (key: 'length' | 'offset' | 'bleed', name: string) => (
    <ValueLine
      id={`${id}-${key}`}
      name={name}
      unit="px"
      value={Math.round(value[key] * 10) / 10}
      least={key === 'length' ? 1 : 0}
      most={most * 10}
      toSlider={(at) => at / most}
      fromSlider={(at) => Math.round(at * most)}
      onChange={(next) => onChange({ ...value, [key]: next })}
    />
  );
  return (
    <div className="grid grid-cols-1 gap-1.5">
      {line('length', t('Length'))}
      {value.japanese
        ? line('bleed', t('Bleed'))
        : line('offset', t('Space between'))}
      <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={`${id}-japanese`}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Japanese marks')}
        </label>
        <Switch
          id={`${id}-japanese`}
          checked={value.japanese}
          onCheckedChange={(japanese) => onChange({ ...value, japanese })}
        />
      </div>
    </div>
  );
}

export const trimMarksForm = featureForm<typeof ID, Asked>({
  id: ID,
  start: (photo) => {
    const { length, offset, japanese, bleed } = trimMarksOf(photo);
    return { length, offset, japanese, bleed };
  },
  Form: TrimMarksForm,
  run: (photo, value) =>
    pressFeature(photo.id, ID, { ...value, ids: idsOf(photo) }),
});
