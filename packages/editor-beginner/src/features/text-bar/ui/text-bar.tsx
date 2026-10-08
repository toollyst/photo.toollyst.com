'use client';

import { cn, msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { ensureFont, fontFamilyOf, valuesOf } from '@photo/engine';
import {
  type Step,
  setTextLook,
  TEXT_LOOKS,
  type TextLook,
  textLookOf,
} from '@photo/engine-director';
import { getTool } from '@photo/engine-tools';
import { Input } from '@photo/ui/components/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { useEffect, useState } from 'react';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import { usePhotoPalette } from '../../../shared/lib/use-photo-palette';
import {
  BarChip,
  BarSeparator,
  GlassBar,
  Swatch,
} from '../../../shared/ui/glass';
import { MoreMenu } from '../../../shared/ui/more-menu';

/** The six fonts to pick from, each shown with a word in it. */
const FONTS = [
  { font: 'g:Bricolage Grotesque', weight: 700, name: msg('Bricolage') },
  { font: 'g:DM Serif Display', weight: 400, name: msg('Serif') },
  { font: 'g:Geist', weight: 400, name: msg('Clean') },
  { font: 'g:Oswald', weight: 400, name: msg('Tall') },
  { font: 'g:Caveat', weight: 700, name: msg('Hand') },
  { font: 'g:Geist Mono', weight: 400, name: msg('Mono') },
] as const;

const SAMPLE = 'Rooftop';

const LOOK_NAMES: Record<TextLook, string> = {
  plain: msg('Plain'),
  shadow: msg('Shadow'),
  box: msg('Box'),
  glow: msg('Glow'),
};

/** How each look's tile shows "Aa": the look itself, in the bar's colors. */
const LOOK_CLASS: Record<TextLook, string> = {
  plain: '',
  shadow: '[text-shadow:0_2px_4px_var(--background)]',
  box: 'rounded-[5px] bg-background px-1',
  glow: '[text-shadow:0_0_8px_var(--warning)]',
};

function FontPicker({
  current,
  onPick,
}: {
  current: unknown;
  onPick: (font: string, weight: number) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [, setReady] = useState(0);
  // The fonts load when the picker opens, so each tile shows its own face.
  useEffect(() => {
    if (!open) return;
    let live = true;
    for (const { font, weight } of FONTS) {
      void ensureFont(font, weight, SAMPLE).then(() => {
        if (live) setReady((n) => n + 1);
      });
    }
    return () => {
      live = false;
    };
  }, [open]);
  const shown = FONTS.find((each) => each.font === current);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <BarChip
            title={t('Font')}
            className="gap-2 pr-2.5 pl-2 text-foreground"
          />
        }
      >
        <span
          aria-hidden="true"
          className="text-lg leading-none"
          style={{ fontFamily: fontFamilyOf(current) }}
        >
          Aa
        </span>
        <span className="text-muted-foreground">
          {shown ? t(shown.name) : t('Font')}
        </span>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        sideOffset={10}
        className="w-[420px] max-w-[calc(100vw-32px)] gap-0 rounded-[14px] p-2"
      >
        <div
          role="listbox"
          aria-label={t('Font')}
          className="grid grid-cols-3 gap-1.5"
        >
          {FONTS.map(({ font, weight, name }) => (
            <button
              key={font}
              type="button"
              role="option"
              aria-selected={font === current}
              onClick={() => {
                onPick(font, weight);
                setOpen(false);
              }}
              className="flex h-[76px] flex-col items-center justify-center gap-1 rounded-[10px] text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-accent aria-selected:text-foreground"
            >
              <span
                className="text-[22px] whitespace-nowrap text-foreground"
                style={{ fontFamily: fontFamilyOf(font), fontWeight: weight }}
              >
                {SAMPLE}
              </span>
              <span className="text-[11px] whitespace-nowrap">{t(name)}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The bar beside a text: what it says, its font, a color from the photo,
 * its look (plain, shadow, box, glow) and the ⋯ menu.
 */
export function TextBar({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const colors = usePhotoPalette(photo);
  const tool = getTool(step.toolId);
  const values = tool ? valuesOf(tool, step) : step.values;
  const look = textLookOf(photo, step.id);
  const store = usePhotoStore.getState;
  const set = (prop: string, value: unknown) =>
    store().editStepProp(photo.id, step.id, `layer.${prop}`, value);
  const color = String(values.color ?? '').toLowerCase();

  return (
    <GlassBar label={t('Text')}>
      <Input
        aria-label={t('Text')}
        value={String(values.text ?? '')}
        onChange={(event) => set('text', event.target.value)}
        className="h-[34px] w-40 rounded-[10px] bg-accent text-[13px]"
      />
      <BarSeparator />
      <FontPicker
        current={values.font}
        onPick={(font, weight) =>
          store().editStepProps(photo.id, step.id, [
            ['layer.font', font],
            ['layer.weight', weight],
          ])
        }
      />
      <BarSeparator />
      {colors.map((each) => (
        <Swatch
          key={each}
          paint={each}
          label={t('Color {color}', { color: each })}
          selected={color === each}
          onClick={() => set('color', each)}
        />
      ))}
      <BarSeparator />
      {TEXT_LOOKS.map((each) => (
        <BarChip
          key={each}
          pressed={look === each}
          aria-label={t(LOOK_NAMES[each])}
          title={t(LOOK_NAMES[each])}
          onClick={() =>
            store().edit(photo.id, (now) => setTextLook(now, step.id, each))
          }
          className="w-[34px] px-0 font-semibold"
        >
          <span className={cn('leading-none', LOOK_CLASS[each])}>Aa</span>
        </BarChip>
      ))}
      <BarSeparator />
      <MoreMenu photo={photo} step={step} />
    </GlassBar>
  );
}

/** The bar beside a text. */
export const textBar = defineLayerBar({
  id: 'text',
  when: (step) => step?.toolId === 'layer:text',
  Bar: ({ photo, step }) =>
    step ? <TextBar photo={photo} step={step} /> : null,
});
