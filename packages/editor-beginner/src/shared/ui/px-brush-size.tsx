'use client';

import { useT } from '@photo/editor';
import type { Size } from '@photo/engine';
import { ValueSlider } from '@photo/ui-fields';
import { useId, useLayoutEffect, useRef } from 'react';

import {
  brushFromSlider,
  brushToSlider,
  PX_BRUSH,
  setPxBrush,
  usePxBrush,
} from '../model/tools/px-brush';
import { arrowStep, ValueLine } from './px-slider';

const shortOf = ({ width, height }: Size) => Math.min(width, height);

/** A tool's brush size, in the photo's pixels: finer the smaller it is. `of`: that of something painted already, and what changes it. */
export function BrushSizeLine({
  frame,
  tool,
  of,
}: {
  frame: Size;
  tool: string;
  of?: { size: number; onChange: (size: number) => void };
}) {
  const t = useT();
  const id = useId();
  const own = usePxBrush(tool, shortOf(frame));
  const size = of?.size ?? own;
  return (
    <ValueLine
      id={id}
      name={t('Brush size')}
      value={size}
      unit="px"
      least={PX_BRUSH.min}
      most={PX_BRUSH.max}
      toSlider={brushToSlider}
      fromSlider={brushFromSlider}
      onChange={of?.onChange ?? ((next) => setPxBrush(tool, next))}
    />
  );
}

const PLACES = 1000;

/** The same on a phone's row: a slider with its number, as wide whatever that is. */
export function BrushSizeRow({ frame, tool }: { frame: Size; tool: string }) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const size = usePxBrush(tool, shortOf(frame));
  useLayoutEffect(() => {
    root.current
      ?.querySelector('[data-slot="slider"] input')
      ?.setAttribute('aria-valuetext', `${size} px`);
  });
  return (
    <div ref={root} className="flex min-w-20 flex-1 items-center gap-2 px-1">
      <ValueSlider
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
