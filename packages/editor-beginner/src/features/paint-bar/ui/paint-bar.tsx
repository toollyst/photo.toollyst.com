'use client';

import { BRUSH_SIZE, msg, type Photo, useBrush, useT } from '@photo/editor';
import type { Step } from '@photo/engine-director';
import { Slider } from '@photo/ui/components/slider';
import { BrushIcon } from 'lucide-react';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import { usePhotoPalette } from '../../../shared/lib/use-photo-palette';
import { useBeginner } from '../../../shared/model/beginner';
import {
  BarChip,
  BarSeparator,
  GlassBar,
  Swatch,
} from '../../../shared/ui/glass';
import { MoreMenu } from '../../../shared/ui/more-menu';

/** Always there besides the photo's own colors. */
const BASICS = [
  { color: '#ffffff', name: msg('White') },
  { color: '#000000', name: msg('Black') },
];

/**
 * The bar beside paint: the brush on or off, its color (white, black or
 * one of the photo's), its size, and the ⋯ menu. Each stroke is one undo.
 */
export function PaintBar({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const colors = usePhotoPalette(photo, 4);
  const painting = useBeginner((s) => s.painting);
  const color = useBeginner((s) => s.paintColor);
  const size = useBrush((s) => s.size);
  const pick = (next: string) => {
    useBeginner.getState().setPaintColor(next);
    useBrush.getState().setErase(false);
    useBeginner.getState().setPainting(true);
  };
  return (
    <GlassBar label={t('Brush')}>
      <BarChip
        pressed={painting}
        onClick={() => useBeginner.getState().setPainting(!painting)}
      >
        <BrushIcon />
        {t('Brush')}
      </BarChip>
      <BarSeparator />
      {BASICS.map((each) => (
        <Swatch
          key={each.color}
          paint={each.color}
          label={t(each.name, undefined, 'color')}
          selected={color === each.color}
          onClick={() => pick(each.color)}
        />
      ))}
      {colors.map((each) => (
        <Swatch
          key={each}
          paint={each}
          label={t('Color {color}', { color: each })}
          selected={color === each}
          onClick={() => pick(each)}
        />
      ))}
      <BarSeparator />
      <Slider
        aria-label={t('Brush size')}
        min={BRUSH_SIZE.min}
        max={BRUSH_SIZE.max}
        value={[size]}
        onValueChange={(next) =>
          useBrush
            .getState()
            .setSize(Array.isArray(next) ? next[0] : Number(next))
        }
        className="mx-2 w-24"
      />
      <BarSeparator />
      <MoreMenu photo={photo} step={step} />
    </GlassBar>
  );
}

/** The bar beside paint. */
export const paintBar = defineLayerBar({
  id: 'paint',
  when: (step) => step?.toolId === 'layer:paint',
  Bar: ({ photo, step }) =>
    step ? <PaintBar photo={photo} step={step} /> : null,
});
