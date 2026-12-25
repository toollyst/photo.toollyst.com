'use client';

import { BRUSH_SIZE, cn, setBrush, useBrush, useT } from '@photo/editor';
import { Slider } from '@photo/ui/components/slider';
import { type ReactNode, useId } from 'react';

/** The size of a tool's brush: its own, whatever the others' are. `sized`: with its number. */
export function BrushSlider({
  tool,
  id,
  sized = false,
  className,
}: {
  tool: string;
  id?: string;
  sized?: boolean;
  className?: string;
}) {
  const t = useT();
  const { size } = useBrush(tool);
  // By a name of its own: a label on the slider is its box's, not its handle's.
  const nameId = useId();
  const name = (
    <span id={nameId} className="sr-only">
      {t('Brush size')}
    </span>
  );
  const slider = (
    <Slider
      id={id}
      aria-labelledby={nameId}
      min={BRUSH_SIZE.min}
      max={BRUSH_SIZE.max}
      value={[size]}
      onValueChange={(next) =>
        setBrush(tool, { size: Array.isArray(next) ? next[0] : Number(next) })
      }
      className={sized ? 'min-w-0 flex-1' : className}
    />
  );
  if (!sized) {
    return (
      <>
        {name}
        {slider}
      </>
    );
  }
  return (
    <div className={cn('flex items-center gap-2', className)}>
      {name}
      {slider}
      {/* As wide as the largest, so the slider never moves for it. */}
      <span
        aria-hidden="true"
        className="w-[3ch] shrink-0 text-right text-xs text-muted-foreground tabular-nums"
      >
        {Math.round(size)}
      </span>
    </div>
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
