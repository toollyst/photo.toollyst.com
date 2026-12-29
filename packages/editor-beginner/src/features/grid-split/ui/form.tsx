'use client';

import type { GridSplit } from '@photo/doc';
import { layerFrame, msg, type Photo, useT } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { useId } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { ValueLine } from '../../../shared/ui/px-slider';

const MOST = 40;

/** A shape into rows and columns of rectangles: how many, how far apart, and guides at their edges. */
function GridForm({
  photo,
  value,
  onChange,
}: {
  photo: Photo;
  value: GridSplit;
  onChange: (value: GridSplit) => void;
}) {
  const t = useT();
  const id = useId();
  const { width, height } = layerFrame(photo);
  const most = Math.max(20, Math.round(Math.min(width, height) / 5));
  const count = (key: 'rows' | 'columns', name: string) => (
    <ValueLine
      id={`${id}-${key}`}
      name={t(name)}
      value={value[key]}
      least={1}
      most={MOST}
      toSlider={(at) => (at - 1) / (MOST - 1)}
      fromSlider={(at) => Math.round(1 + at * (MOST - 1))}
      onChange={(next) => onChange({ ...value, [key]: next })}
    />
  );
  return (
    <div className="grid grid-cols-1 gap-3">
      {count('rows', msg('Rows'))}
      {count('columns', msg('Columns'))}
      <ValueLine
        id={`${id}-gutter`}
        name={t('Space between')}
        unit="px"
        value={value.gutter ?? 0}
        least={0}
        most={most}
        toSlider={(at) => at / most}
        fromSlider={(at) => Math.round(at * most)}
        onChange={(gutter) => onChange({ ...value, gutter })}
      />
      <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={`${id}-guides`}
          className="flex-1 text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Guides at the edges')}
        </label>
        <Switch
          id={`${id}-guides`}
          checked={!!value.guides}
          onCheckedChange={(guides) => onChange({ ...value, guides })}
        />
      </div>
    </div>
  );
}

export const gridSplitForm = featureForm<'split-into-grid', GridSplit>({
  id: 'split-into-grid',
  start: (photo) => {
    const { width, height } = layerFrame(photo);
    return {
      rows: 3,
      columns: 3,
      gutter: Math.round(Math.min(width, height) / 100),
      guides: false,
    };
  },
  Form: GridForm,
});
