'use client';

import { addHarmony } from '@photo/doc';
import {
  ColorButton,
  msg,
  newSwatch,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { HARMONY_RULES, type HarmonyRule, harmonyColors } from '@photo/engine';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { PlusIcon } from 'lucide-react';
import { useState } from 'react';

import { BarChip, Swatch } from '../../../shared/ui/glass';

const RULES: Record<HarmonyRule, string> = {
  analogous: msg('Analogous'),
  monochromatic: msg('Monochromatic'),
  triad: msg('Triad'),
  complementary: msg('Complementary'),
  'split-complementary': msg('Split complementary'),
  square: msg('Square harmony'),
  compound: msg('Compound'),
  shades: msg('Shades'),
};

/** Colors that go with one, by a rule: each kept by a press, or all as a group. They are only swatches: nothing on the photo changes. */
export function ColorGuide({
  photoId,
  from,
}: {
  photoId: string;
  /** The color to go with, until another is picked. */
  from: string;
}) {
  const t = useT();
  const [own, setOwn] = useState<{ from: string; color: string } | null>(null);
  const [rule, setRule] = useState<HarmonyRule>('analogous');
  const base = own?.from === from ? own.color : from;
  return (
    <section
      aria-label={t('Colors that go together')}
      data-color-guide={rule}
      className="grid grid-cols-1 gap-2 border-t pt-3"
    >
      <h3 className="m-0 text-xs font-medium whitespace-nowrap">
        {t('Colors that go together')}
      </h3>
      <div className="flex items-center gap-1.5">
        <ColorButton
          label={t('Color to go with')}
          value={base}
          onChange={(color) => setOwn({ from, color })}
        />
        <NativeSelect
          aria-label={t('How they go together')}
          value={rule}
          onChange={(event) => setRule(event.target.value as HarmonyRule)}
          className="min-w-0 flex-1 pointer-coarse:[&>select]:h-11"
        >
          {HARMONY_RULES.map((each) => (
            <NativeSelectOption key={each} value={each}>
              {t(RULES[each])}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-wrap items-center">
        {harmonyColors(base, rule).map((color, index) => (
          <Swatch
            // biome-ignore lint/suspicious/noArrayIndexKey: two of a rule may be alike
            key={index}
            paint={color}
            label={t('Keep {color}', { color })}
            selected={false}
            onClick={() => newSwatch(photoId, { name: color, color })}
          />
        ))}
        <BarChip
          onClick={() =>
            usePhotoStore
              .getState()
              .edit(photoId, (photo) =>
                addHarmony(photo, base, rule, `${t(RULES[rule])} ${base}`),
              )
          }
          className="ml-auto"
        >
          <PlusIcon className="size-4" />
          {t('Keep as a group')}
        </BarChip>
      </div>
    </section>
  );
}
