'use client';

import { layerFrame, type Photo, useT } from '@photo/editor';
import { Slider } from '@photo/ui/components/slider';
import { useLayoutEffect, useRef } from 'react';

import {
  brushFromSlider,
  brushToSlider,
  setPxBrush,
  usePxBrush,
} from '../../../shared/model/px-brush';
import { arrowStep } from '../../../shared/ui/px-slider';
import type { BrushTool } from '../model/settings';

const PLACES = 1000;

/** The brush's size on a phone's row: a slider with its number, as wide whatever that is. */
export function PhoneSize({ photo, tool }: { photo: Photo; tool: BrushTool }) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const { width, height } = layerFrame(photo);
  const size = usePxBrush(tool, Math.min(width, height));
  useLayoutEffect(() => {
    root.current
      ?.querySelector('[data-slot="slider"] input')
      ?.setAttribute('aria-valuetext', `${size} px`);
  });
  return (
    <div ref={root} className="flex min-w-20 flex-1 items-center gap-2 px-1">
      <Slider
        aria-label={t('Brush size')}
        min={0}
        max={PLACES}
        value={[Math.round(brushToSlider(size) * PLACES)]}
        onKeyDownCapture={(event) => {
          const by = arrowStep(event);
          if (by) setPxBrush(tool, size + by);
        }}
        onValueChange={(next) =>
          setPxBrush(
            tool,
            brushFromSlider(
              (Array.isArray(next) ? next[0] : Number(next)) / PLACES,
            ),
          )
        }
        className="min-w-0 flex-1"
      />
      <span
        aria-hidden="true"
        className="w-[4ch] shrink-0 text-right text-xs text-muted-foreground tabular-nums"
      >
        {size}
      </span>
    </div>
  );
}
