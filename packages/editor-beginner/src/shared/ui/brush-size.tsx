'use client';

import { BRUSH_SIZE, setBrush, useBrush, useT } from '@photo/editor';
import { Slider } from '@photo/ui/components/slider';
import type { ReactNode } from 'react';

/** The size of a tool's brush: its own, whatever the others' are. */
export function BrushSlider({
  tool,
  id,
  className,
}: {
  tool: string;
  id?: string;
  className?: string;
}) {
  const t = useT();
  const { size } = useBrush(tool);
  return (
    <Slider
      id={id}
      aria-label={t('Brush size')}
      min={BRUSH_SIZE.min}
      max={BRUSH_SIZE.max}
      value={[size]}
      onValueChange={(next) =>
        setBrush(tool, { size: Array.isArray(next) ? next[0] : Number(next) })
      }
      className={className}
    />
  );
}

/** `BrushSlider` under its name, with what explains it. */
export function BrushSize({
  tool,
  id,
  help,
}: {
  tool: string;
  id: string;
  help?: ReactNode;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="flex items-center gap-1.5">
        <label
          htmlFor={id}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Brush size')}
        </label>
        {help}
      </div>
      <BrushSlider tool={tool} id={id} />
    </div>
  );
}
