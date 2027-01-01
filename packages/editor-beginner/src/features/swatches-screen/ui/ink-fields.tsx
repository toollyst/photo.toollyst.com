'use client';

import { addInkTint } from '@photo/doc';
import { editSwatch, type Photo, usePhotoStore, useT } from '@photo/editor';
import { PlusIcon } from 'lucide-react';

import { BarChip } from '../../../shared/ui/glass';
import { NameField } from '../../../shared/ui/name-field';
import { NamedLine } from '../../../shared/ui/named-line';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { SwitchLine } from '../../../shared/ui/switch-line';

type Swatch = NonNullable<NonNullable<Photo['library']>['swatches']>[number];

/** Whether a swatch is printed with an ink of its own: the ink's name, how much of it, and the four that stand for it. */
export function InkFields({
  photo,
  swatch: { id, ink },
  onPick,
}: {
  photo: Photo;
  swatch: Swatch;
  onPick: (id: string) => void;
}) {
  const t = useT();
  const change = (next: Partial<NonNullable<Swatch['ink']>>) =>
    editSwatch(photo.id, id, { ink: next });
  return (
    <>
      <SwitchLine
        name={t('Spot color')}
        checked={!!ink}
        onChange={(on) => editSwatch(photo.id, id, { ink: on ? {} : null })}
      />
      {ink ? (
        <>
          <NameField
            label={t('Ink name')}
            value={ink.name}
            onChange={(name) => change({ name })}
          />
          <NamedLine name={t('Amount of ink')}>
            <SettledNumber
              label={t('Amount of ink')}
              mark="%"
              value={ink.tint}
              min={1}
              max={100}
              onChange={(tint) => change({ tint })}
              className="w-20"
            />
          </NamedLine>
          <NamedLine name={t('Printed without it')}>
            <span className="grid grid-cols-4 gap-1">
              {(['C', 'M', 'Y', 'K'] as const).map((name, i) => (
                <SettledNumber
                  key={name}
                  label={t('{ink} instead of it', { ink: name })}
                  mark={name}
                  value={ink.cmyk?.[i] ?? null}
                  open
                  min={0}
                  max={100}
                  onChange={(value) => {
                    const cmyk: [number, number, number, number] = [
                      ...(ink.cmyk ?? [0, 0, 0, 0]),
                    ];
                    cmyk[i] = value;
                    change({ cmyk });
                  }}
                  className="w-11"
                />
              ))}
            </span>
          </NamedLine>
          <div className="flex flex-wrap gap-1">
            <BarChip
              onClick={() => {
                const made = usePhotoStore
                  .getState()
                  .edit(photo.id, (now) =>
                    addInkTint(now, id, ink.tint > 50 ? 50 : ink.tint / 2),
                  );
                if (made) onPick(made);
              }}
            >
              <PlusIcon className="size-4" />
              {t('Add a tint')}
            </BarChip>
          </div>
        </>
      ) : null}
    </>
  );
}
