'use client';

import { SettingRows, useT } from '@photo/editor';
import { MIXER_BANDS } from '@photo/engine';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import type { CSSProperties } from 'react';
import type { LayerValues } from '../../model/layer-values';
import { MIXER_TOOL, PULLS, useColorView } from '../../model/stage/color-view';
import { Swatch } from '../glass';
import { LayerRow } from '../layer-row';
import { PullButton } from '../pull-button';
import { ReachButton } from '../reach-button';

/** The values of the Color mixer this shows, for a form beside it to leave out. */
export const MIXER_SHOWN: readonly string[] = MIXER_BANDS.flatMap(({ id }) =>
  PULLS.map((pull) => `${id}${pull}`),
);

/** A color of the wheel, whatever the theme: it stands for the photo's. */
const hsl = (hue: number, saturation: number, lightness: number) =>
  `hsl(${(hue + 360) % 360} ${saturation}% ${lightness}%)`;
const across = (...colors: string[]) =>
  `linear-gradient(to right, ${colors.join(', ')})`;

/** What each slider's ends make of a color: as far round the wheel as the mixer turns it, gray to full, dark to light. */
const bandsOf = (hue: number) =>
  ({
    '--mix-hue': across(
      ...[-30, -15, 0, 15, 30].map((by) => hsl(hue + by, 85, 50)),
    ),
    '--mix-saturation': across(hsl(hue, 0, 50), hsl(hue, 100, 50)),
    '--mix-luminance': across(
      hsl(hue, 80, 12),
      hsl(hue, 80, 50),
      hsl(hue, 80, 88),
    ),
  }) as CSSProperties;

const TRACKS = {
  Hue: '[--band:var(--mix-hue)]',
  Saturation: '[--band:var(--mix-saturation)]',
  Luminance: '[--band:var(--mix-luminance)]',
} as const;

/**
 * The Color mixer: a color of eight, and how it is turned, how strong and
 * how light it becomes. The color is found on the photo as well as here,
 * and what of it a drag there changes is picked beside that.
 */
export function MixerEditor({ of }: { of: LayerValues }) {
  const t = useT();
  const { band, pull, moving } = useColorView();
  const shown = MIXER_BANDS.find(({ id }) => id === band) ?? MIXER_BANDS[0];
  return (
    <div data-mixer className="grid grid-cols-1 gap-2.5">
      <div className="flex items-center gap-1.5">
        <PullButton photoId={of.photoId} />
        <ToggleGroup
          aria-label={t('What dragging on the photo changes')}
          variant="outline"
          size="sm"
          spacing={0}
          className="min-w-0 flex-1"
          value={[pull]}
          onValueChange={(next) => {
            const picked = PULLS.find((each) => each === next[0]);
            if (picked) useColorView.setState({ pull: picked });
          }}
        >
          {PULLS.map((each) => (
            <ToggleGroupItem
              key={each}
              value={each}
              className="flex-auto text-xs whitespace-nowrap group-data-[spacing=0]/toggle-group:px-1.5 aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:h-11"
            >
              {t(each)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="@container">
        <fieldset
          aria-label={t('Color of the mixer')}
          className="grid grid-cols-8 justify-items-center gap-y-1 pb-1.5 pointer-coarse:grid-cols-4 pointer-coarse:gap-y-3 pointer-coarse:@min-[23.5rem]:grid-cols-8"
        >
          {MIXER_BANDS.map(({ id, label, hue }) => {
            const changed = PULLS.some((each) => of.changed(`${id}${each}`));
            return (
              <span
                key={id}
                data-band={id}
                data-moving={
                  moving.some((key) => key.startsWith(id)) || undefined
                }
                className="relative grid rounded-full data-moving:bg-brand/25"
              >
                <Swatch
                  paint={hsl(hue, 85, 50)}
                  label={
                    changed
                      ? t('{name}, changed', { name: t(label) })
                      : t(label)
                  }
                  name={t(label)}
                  without={of.without(PULLS.map((each) => `${id}${each}`))}
                  selected={id === shown.id}
                  onClick={() => useColorView.setState({ band: id })}
                />
                {changed ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-full left-1/2 mt-1 size-1 -translate-x-1/2 rounded-full bg-brand"
                  />
                ) : null}
              </span>
            );
          })}
        </fieldset>
      </div>
      <div className="flex h-8 items-center justify-between gap-2 pointer-coarse:h-11">
        <h4 className="m-0 text-xs font-medium whitespace-nowrap">
          {t(shown.label)}
        </h4>
        <ReachButton of={of} tool={MIXER_TOOL} />
      </div>
      <div style={bandsOf(shown.hue)}>
        <SettingRows inset>
          {PULLS.map((each) => (
            <div
              key={`${shown.id}${each}`}
              data-value={`${shown.id}${each}`}
              className="col-span-2 grid grid-cols-subgrid"
            >
              <LayerRow
                of={of}
                toolId={MIXER_TOOL}
                field={`${shown.id}${each}`}
                short={each}
                track={TRACKS[each]}
              />
            </div>
          ))}
        </SettingRows>
      </div>
    </div>
  );
}
