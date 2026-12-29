'use client';

import { recolor } from '@photo/doc';
import { ColorButton, msg, type Photo, useT } from '@photo/editor';
import { ArrowRightIcon, RotateCcwIcon } from 'lucide-react';
import { useId, useState } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { selectedIn } from '../../../shared/lib/selected-in';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';
import { useRecolor } from '../model/session';

/** A design traced from a photo may have hundreds. */
const FIRST = 24;

const SHIFTS = [
  { key: 'hue', name: msg('Hue'), unit: '°', most: 180 },
  { key: 'saturation', name: msg('Saturation'), unit: '%', most: 100 },
  { key: 'lightness', name: msg('Lightness'), unit: '%', most: 100 },
] as const;

/**
 * Every color the design uses beside what it is to be: any of them turned
 * into another wherever it is, and the rest moved together. None are put
 * together for being alike, and nothing is changed that wasn't asked for.
 */
function RecolorScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const selected = selectedIn(photo);
  const [only, setOnly] = useState(true);
  const [all, setAll] = useState(false);
  const ids = only ? selected : [];
  const { colors, into, shift, changed, turn, move, back } = useRecolor(
    photo,
    ids,
  );
  const shown = all ? colors : colors.slice(0, FIRST);
  return (
    <div data-recolor={colors.length} className="grid grid-cols-1 gap-3">
      {selected.length ? (
        <div
          role="toolbar"
          aria-label={t('What is recolored')}
          className="flex"
        >
          <BarChip pressed={only} onClick={() => setOnly(true)}>
            {t('Selected layer')}
          </BarChip>
          <BarChip pressed={!only} onClick={() => setOnly(false)}>
            {t('All layers')}
          </BarChip>
        </div>
      ) : null}
      {colors.length ? (
        <ul
          aria-label={t('Colors used')}
          className="m-0 grid list-none grid-cols-1 gap-1 p-0"
        >
          {shown.map((color) => {
            const to = into[color];
            const now = to ?? recolor(color, shift);
            return (
              <li
                key={color}
                data-used={color}
                className="flex h-10 items-center gap-2 pointer-coarse:h-12"
              >
                <span
                  aria-hidden="true"
                  className="size-8 shrink-0 rounded-xl border pointer-coarse:size-11"
                  style={{ background: color }}
                />
                <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <ColorButton
                  label={t('{color} becomes', { color })}
                  value={now}
                  onChange={(next) => turn(color, next)}
                />
                <span className="text-xs text-muted-foreground uppercase tabular-nums">
                  {now}
                </span>
                {to ? (
                  <BarTile
                    label={t('Back to {color}', { color })}
                    icon={<RotateCcwIcon className="size-3.5" />}
                    onClick={() => turn(color, null)}
                    className="ml-auto pointer-coarse:size-11"
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <Says>{t('There is no color of its own here.')}</Says>
      )}
      {colors.length > shown.length ? (
        <BarChip onClick={() => setAll(true)} className="justify-self-start">
          {t('Show all {count}', { count: colors.length })}
        </BarChip>
      ) : null}
      {colors.length ? (
        <section
          aria-label={t('All of them together')}
          className="grid grid-cols-1 gap-0.5 border-t pt-3"
        >
          <h3 className="m-0 text-xs font-medium whitespace-nowrap">
            {t('All of them together')}
          </h3>
          {SHIFTS.map(({ key, name, unit, most }) => (
            <ValueLine
              key={key}
              id={`${id}-${key}`}
              name={t(name)}
              unit={unit}
              value={shift[key]}
              least={-most}
              most={most}
              both
              toSlider={(value) => value / most}
              fromSlider={(at) => Math.round(at * most)}
              onChange={(value) => move({ [key]: value })}
            />
          ))}
        </section>
      ) : null}
      <BarChip
        disabled={!changed}
        onClick={back}
        className="justify-self-start"
      >
        <RotateCcwIcon className="size-4" />
        {t('As they were')}
      </BarChip>
    </div>
  );
}

export const recolorScreen: FeatureScreen = {
  id: 'recolor',
  Screen: RecolorScreen,
};
