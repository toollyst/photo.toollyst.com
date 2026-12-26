'use client';

import type { Step } from '@photo/doc';
import { type Photo, useT } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { useId } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { onlyOf, onlyWords, switchOnly, WHY } from '../model/switch';

/**
 * Whether the layer selected is for the one under it only, and, of a thing,
 * by its shape or by how light it is. Faint, with the reason, where it
 * can't be; not there over the photo itself.
 */
export function OnlyBelow({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const id = useId();
  const only = onlyOf(photo, step.id);
  if (!only) return null;
  const { on, how, held, brightness, brightnessHeld } = only;
  return (
    <section
      data-only-below={how}
      className="grid grid-cols-1 gap-1 pt-2 pr-6 pointer-coarse:pr-11"
    >
      <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={id}
          className="min-w-0 flex-1 text-(length:--text-ui) [overflow-wrap:anywhere] has-[~[data-disabled]]:opacity-50"
        >
          {onlyWords(only, t)}
        </label>
        <Switch
          id={id}
          checked={on}
          disabled={!!held}
          aria-describedby={held ? `${id}-why` : undefined}
          onCheckedChange={(next) =>
            switchOnly(photo.id, step.id, { on: next })
          }
        />
      </div>
      {held ? (
        <p
          id={`${id}-why`}
          className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {t(WHY[held])}
        </p>
      ) : null}
      {how === 'inside' && on ? (
        <fieldset
          aria-label={t('What it goes by')}
          aria-describedby={brightnessHeld ? `${id}-by` : undefined}
          className="m-0 flex flex-wrap gap-1 border-0 p-0"
        >
          {[
            { by: false, name: t('By its shape') },
            { by: true, name: t('By its brightness') },
          ].map(({ by, name }) => (
            <BarChip
              key={name}
              data-by={by ? 'brightness' : 'shape'}
              pressed={!!brightness === by}
              disabled={by && !!brightnessHeld}
              onClick={() =>
                switchOnly(photo.id, step.id, { on: true, brightness: by })
              }
              className="flex-auto text-xs"
            >
              {name}
            </BarChip>
          ))}
          {brightnessHeld ? (
            <p
              id={`${id}-by`}
              className="m-0 w-full text-xs text-muted-foreground [overflow-wrap:anywhere]"
            >
              {t(WHY[brightnessHeld])}
            </p>
          ) : null}
        </fieldset>
      ) : null}
    </section>
  );
}
