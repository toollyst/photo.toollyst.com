'use client';

import type { MeshHighlight } from '@photo/doc';
import { msg, type Photo, pressFeature, useT } from '@photo/editor';
import { useId } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { pressTool } from '../../../shared/lib/photo-layers';
import { GRADIENT_TOOL } from '../../../shared/ui/fill-part';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';

type MeshPick = {
  columns: number;
  rows: number;
  /** Where it is lighter. */
  to: 'none' | MeshHighlight['to'];
  amount: number;
};

const LINES = { least: 2, most: 30, typed: 200 };
const WHERE: readonly { to: MeshPick['to']; name: string }[] = [
  { to: 'none', name: msg('Even') },
  { to: 'center', name: msg('Light in the middle') },
  { to: 'edge', name: msg('Light at the edge') },
];

/** How many points of color a shape is given, and where it starts lighter. */
function MeshForm({
  value,
  onChange,
}: {
  photo: Photo;
  value: MeshPick;
  onChange: (value: MeshPick) => void;
}) {
  const t = useT();
  const id = useId();
  const span = LINES.most - LINES.least;
  const count = (key: 'columns' | 'rows', name: string) => (
    <ValueLine
      id={`${id}-${key}`}
      name={t(name)}
      value={value[key]}
      least={LINES.least}
      most={LINES.typed}
      toSlider={(at) => (at - LINES.least) / span}
      fromSlider={(at) => Math.round(LINES.least + at * span)}
      onChange={(next) => onChange({ ...value, [key]: next })}
    />
  );
  return (
    <div className="grid grid-cols-1 gap-1.5">
      {count('columns', msg('Points across'))}
      {count('rows', msg('Points down'))}
      <div
        role="toolbar"
        aria-label={t('Where it is lighter')}
        className="flex flex-wrap gap-1"
      >
        {WHERE.map(({ to, name }) => (
          <BarChip
            key={to}
            data-light={to}
            pressed={to === value.to}
            onClick={() => onChange({ ...value, to })}
          >
            {t(name)}
          </BarChip>
        ))}
      </div>
      {value.to === 'none' ? null : (
        <ValueLine
          id={`${id}-amount`}
          name={t('How light')}
          unit="%"
          value={value.amount}
          least={0}
          most={100}
          toSlider={(at) => at / 100}
          fromSlider={(at) => Math.round(at * 100)}
          onChange={(amount) => onChange({ ...value, amount })}
        />
      )}
    </div>
  );
}

export const meshForm = featureForm<'create-gradient-mesh', MeshPick>({
  id: 'create-gradient-mesh',
  start: () => ({ columns: 4, rows: 4, to: 'center', amount: 50 }),
  Form: MeshForm,
  run: async (photo, { columns, rows, to, amount }) => {
    const done = await pressFeature(photo.id, 'create-gradient-mesh', {
      columns,
      rows,
      ...(to === 'none' ? {} : { highlight: { to, amount } }),
    });
    // Its points are what comes next.
    if (done) pressTool(photo.id, GRADIENT_TOOL);
    return done;
  },
});
