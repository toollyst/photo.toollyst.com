'use client';

import { type Step, setTextLook, TEXT_LOOKS, textLookOf } from '@photo/doc';
import {
  cn,
  type Photo,
  Setting,
  SettingRows,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { fontFamilyOf, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { usePhotoPalette } from '../../../shared/lib/use-photo-palette';
import { BarChip, Swatch } from '../../../shared/ui/glass';
import {
  FONTS,
  LOOK_CLASS,
  LOOK_NAMES,
  SAMPLE,
  useFontFaces,
} from '../lib/looks';

/**
 * What a text shows first: its words, six fonts to pick at once (any other
 * is in the form), a color from the photo or any, and its look.
 */
function TextPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  useFontFaces(true);
  const colors = usePhotoPalette(photo);
  const tool = getTool(step.toolId);
  const values = tool ? valuesOf(tool, step) : step.values;
  const look = textLookOf(photo, step.id);
  const store = usePhotoStore.getState;
  const color = String(values.color ?? '').toLowerCase();
  return (
    <div className="grid grid-cols-1 gap-3">
      <SettingRows inset>
        <Setting photo={photo} step={step} field="text" idPrefix="own" />
      </SettingRows>
      <div
        role="toolbar"
        aria-label={t('Font')}
        className="grid grid-cols-3 gap-1"
      >
        {FONTS.map(({ font, weight, name }) => (
          <button
            key={font}
            type="button"
            aria-pressed={font === values.font}
            onClick={() =>
              store().editStepProps(photo.id, step.id, [
                ['layer.font', font],
                ['layer.weight', weight],
              ])
            }
            className="flex h-[54px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:text-foreground"
          >
            <span
              className="text-base whitespace-nowrap text-foreground"
              style={{ fontFamily: fontFamilyOf(font), fontWeight: weight }}
            >
              {SAMPLE}
            </span>
            <span className="text-2xs whitespace-nowrap">{t(name)}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-y-1.5">
        {colors.map((each) => (
          <Swatch
            key={each}
            paint={each}
            label={t('Color {color}', { color: each })}
            selected={color === each}
            onClick={() =>
              store().editStepProp(photo.id, step.id, 'layer.color', each)
            }
          />
        ))}
      </div>
      <SettingRows inset>
        <Setting photo={photo} step={step} field="color" idPrefix="own" />
      </SettingRows>
      <div className="grid grid-cols-4 gap-1">
        {TEXT_LOOKS.map((each) => (
          <BarChip
            key={each}
            pressed={look === each}
            onClick={() =>
              store().edit(photo.id, (now) => setTextLook(now, step.id, each))
            }
            className="h-[54px] min-w-0 flex-col gap-1 px-0"
          >
            <span
              aria-hidden="true"
              className={cn('leading-none font-semibold', LOOK_CLASS[each])}
            >
              Aa
            </span>
            <span className="text-2xs">{t(LOOK_NAMES[each])}</span>
          </BarChip>
        ))}
      </div>
    </div>
  );
}

export const textPart: OwnPart = {
  id: 'text',
  when: (step) => step.toolId === 'layer:text',
  Part: TextPart,
  omit: ['text', 'color'],
};
