'use client';

import { type Photo, translate, useT } from '@photo/editor';

import { featureForm } from '../../../shared/lib/feature-forms';
import { fillWays } from '../../../shared/lib/fill-ways';
import { sayDone } from '../../../shared/model/tools/area-work';
import { keepFill, lastFill } from '../../../shared/model/tools/last-fill';
import { BarChip } from '../../../shared/ui/glass';

/** The way picked, and what each has been set to since Fill opened. */
export type FillPick = { way: string; values: Record<string, unknown> };

/** Fill as it opens: the way used last on this device, each as it was kept. */
export function startFill(photo: Photo): FillPick {
  const ways = fillWays();
  const { way, values: kept } = lastFill();
  return {
    way: ways.some(({ id }) => id === way) ? (way as string) : ways[0].id,
    values: Object.fromEntries(
      ways.map((each) => [each.id, each.start(photo, kept?.[each.id])]),
    ),
  };
}

/** Fills with what was picked, and keeps it for the next time. */
export async function applyFill(photo: Photo, { way, values }: FillPick) {
  const picked = fillWays().find(({ id }) => id === way);
  if (!picked) return false;
  keepFill(picked, values[way]);
  const done = await picked.fill(photo, values[way]);
  if (done) sayDone(translate('Filled what is selected.'));
  return done;
}

/** Fill: the ways at the top, the picked one's values under them. */
function FillForm({
  photo,
  value: { way, values },
  onChange,
}: {
  photo: Photo;
  value: FillPick;
  onChange: (value: FillPick) => void;
}) {
  const t = useT();
  const picked = fillWays().find(({ id }) => id === way);
  return (
    <div className="grid grid-cols-1 gap-4">
      <div
        role="toolbar"
        aria-label={t('Fill with')}
        className="flex flex-wrap gap-1"
      >
        {fillWays().map(({ id, name }) => (
          <BarChip
            key={id}
            data-fill-way={id}
            pressed={id === way}
            onClick={() => onChange({ way: id, values })}
            className="shrink-0"
          >
            {t(name)}
          </BarChip>
        ))}
      </div>
      {picked ? (
        <picked.Values
          key={picked.id}
          photo={photo}
          value={values[way]}
          onChange={(next) =>
            onChange({ way, values: { ...values, [way]: next } })
          }
        />
      ) : null}
    </div>
  );
}

export const fillForm = featureForm<'fill-area', FillPick>({
  id: 'fill-area',
  start: startFill,
  Form: FillForm,
  run: applyFill,
});
