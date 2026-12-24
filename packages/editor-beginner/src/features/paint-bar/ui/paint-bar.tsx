'use client';

import type { Step } from '@photo/doc';
import {
  msg,
  type Photo,
  setBrush,
  takeTool,
  toggleTool,
  useHeldTool,
  useT,
} from '@photo/editor';
import { BrushIcon } from 'lucide-react';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import { usePhotoPalette } from '../../../shared/lib/use-photo-palette';
import { usePaint } from '../../../shared/model/paint';
import { BrushSlider } from '../../../shared/ui/brush-size';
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
function PaintBar({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const colors = usePhotoPalette(photo, 4);
  const painting = useHeldTool(photo.id) === 'brush';
  const color = usePaint((s) => s.color);
  const pick = (next: string) => {
    usePaint.setState({ color: next });
    setBrush('brush', { erase: false });
    takeTool(photo.id, 'brush');
  };
  return (
    <GlassBar label={t('Brush')}>
      <BarChip pressed={painting} onClick={() => toggleTool(photo.id, 'brush')}>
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
      <BrushSlider tool="brush" className="mx-2 w-24" />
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
