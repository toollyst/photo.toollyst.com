'use client';

import { useT } from '@photo/editor';
import { Slider } from '@photo/ui/components/slider';
import { cn } from '@photo/ui/lib/utils';

import { BRUSH_SIZES, isShapeTool, useCanvasTools } from '../model/tools';

function Swatch({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
      {label}
      <input
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="size-6 cursor-pointer rounded-md border bg-transparent p-0.5"
      />
    </label>
  );
}

function Amount({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground">
      {label}
      <Slider
        aria-label={label}
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(next) => onChange(Array.isArray(next) ? next[0] : next)}
        className="w-20 data-horizontal:w-20"
      />
    </span>
  );
}

/** The chosen tool's options, over the canvas: brush color, size and softness, or a shape's color. */
export function ToolOptions({ className }: { className?: string }) {
  const t = useT();
  const { tool, color, size, soft, shapeColor, set } = useCanvasTools();
  const brush = tool === 'brush' || tool === 'eraser';
  if (!brush && !isShapeTool(tool) && tool !== 'pen') return null;
  return (
    <fieldset
      aria-label={t('Tool options')}
      className={cn(
        'flex max-w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border bg-background/95 px-3 py-1.5 shadow-sm',
        className,
      )}
    >
      {tool === 'brush' ? (
        <Swatch
          label={t('Color')}
          value={color}
          onChange={(value) => set({ color: value })}
        />
      ) : null}
      {brush ? (
        <>
          <Amount
            label={t('Size')}
            value={size}
            min={BRUSH_SIZES.min}
            max={BRUSH_SIZES.max}
            step={0.1}
            onChange={(value) => set({ size: value })}
          />
          <Amount
            label={t('Softness')}
            value={soft}
            min={0}
            max={100}
            step={1}
            onChange={(value) => set({ soft: value })}
          />
        </>
      ) : (
        <Swatch
          label={
            tool === 'line'
              ? t('Line color')
              : tool === 'pen'
                ? t('Color: a closed shape’s fill, an open line’s outline')
                : t('Fill')
          }
          value={shapeColor}
          onChange={(value) => set({ shapeColor: value })}
        />
      )}
    </fieldset>
  );
}
