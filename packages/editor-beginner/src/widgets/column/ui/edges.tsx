'use client';

import { cn } from '@photo/editor';
import { useRef } from 'react';

const STEP = 16;

/**
 * An edge of the column a hand drags, or moves by the arrows with the
 * focus on it; a double click puts it back.
 */
export function Edge({
  label,
  along,
  value,
  min,
  max,
  onChange,
  onReset,
  className,
}: {
  label: string;
  /** `x`: the column's left edge, wider to the left. `y`: under the layers. */
  along: 'x' | 'y';
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  onReset: () => void;
  className?: string;
}) {
  const from = useRef<{ at: number; value: number } | null>(null);
  const at = (event: React.PointerEvent) =>
    along === 'x' ? -event.clientX : event.clientY;
  const set = (next: number) => onChange(Math.min(max, Math.max(min, next)));
  return (
    // biome-ignore lint/a11y/useSemanticElements: a separator that is moved is a widget, not an <hr>
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={along === 'x' ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        from.current = { at: at(event), value };
      }}
      onPointerMove={(event) => {
        const start = from.current;
        if (start) set(start.value + at(event) - start.at);
      }}
      onLostPointerCapture={() => {
        from.current = null;
      }}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        const more = along === 'x' ? 'ArrowLeft' : 'ArrowDown';
        const less = along === 'x' ? 'ArrowRight' : 'ArrowUp';
        if (event.key !== more && event.key !== less) return;
        event.preventDefault();
        set(value + (event.key === more ? STEP : -STEP));
      }}
      className={cn(
        'group/edge absolute z-10 touch-none outline-none',
        along === 'x'
          ? 'inset-y-0 -left-1 w-2 cursor-ew-resize pointer-coarse:-left-2 pointer-coarse:w-4'
          : 'inset-x-0 h-2 -translate-y-1 cursor-ns-resize pointer-coarse:h-4 pointer-coarse:-translate-y-2',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute bg-brand opacity-0 transition-opacity group-hover/edge:opacity-60 group-focus-visible/edge:opacity-100 group-active/edge:opacity-100 motion-reduce:transition-none',
          along === 'x'
            ? 'inset-y-0 left-1/2 w-0.5 -translate-x-1/2'
            : 'inset-x-0 top-1/2 h-0.5 -translate-y-1/2',
        )}
      />
    </div>
  );
}
