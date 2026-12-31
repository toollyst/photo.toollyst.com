'use client';

import { SettingRows, useT } from '@photo/editor';
import { type CSSProperties, Fragment } from 'react';
import type { LayerValues } from '../../model/layer-values';
import { GRAY_TOOL, useColorView } from '../../model/stage/color-view';
import { LayerRow } from '../layer-row';
import { PullButton } from '../pull-button';

/** The six colors a gray is made from, where each is on the wheel. */
const COLORS = [
  ['reds', 0],
  ['yellows', 60],
  ['greens', 120],
  ['cyans', 180],
  ['blues', 240],
  ['magentas', 300],
] as const;
const TINT = ['tint', 'tintHue', 'tintSaturation'] as const;

/** The values of Black & white this shows, for a form beside it to leave out. */
export const GRAY_SHOWN: readonly string[] = [
  ...COLORS.map(([key]) => key),
  ...TINT,
];

/** Black & white: how light each color becomes, by its slider or dragged on the photo, and a tint of it all. */
export function GrayEditor({ of }: { of: LayerValues }) {
  const t = useT();
  const { moving } = useColorView();
  return (
    <div data-gray className="grid grid-cols-1 gap-2.5">
      <div className="flex items-center gap-1.5">
        <PullButton photoId={of.photoId} />
        <span className="text-xs text-muted-foreground">
          {t('Drag a color on the photo')}
        </span>
      </div>
      <SettingRows inset>
        {COLORS.map(([key, hue]) => (
          <div
            key={key}
            data-value={key}
            data-moving={moving.includes(key) || undefined}
            style={
              {
                '--gray-band': `linear-gradient(to right, hsl(${hue} 60% 8%), hsl(${hue} 75% 50%), hsl(${hue} 60% 92%))`,
              } as CSSProperties
            }
            className="col-span-2 -mx-1.5 grid grid-cols-subgrid rounded-lg px-1.5 data-moving:bg-brand/10"
          >
            <LayerRow
              of={of}
              toolId={GRAY_TOOL}
              field={key}
              track="[--band:var(--gray-band)]"
            />
          </div>
        ))}
        {TINT.map((key) =>
          key === 'tint' || of.values.tint === true ? (
            <Fragment key={key}>
              <LayerRow of={of} toolId={GRAY_TOOL} field={key} />
            </Fragment>
          ) : null,
        )}
      </SettingRows>
    </div>
  );
}
