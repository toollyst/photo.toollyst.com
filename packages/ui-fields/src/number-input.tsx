'use client';

import { cn } from '@photo/ui/lib/utils';
import { useState } from 'react';

/** The look of a small text or number box in a form. */
export const inputClass =
  'h-8 w-full min-w-0 rounded-xl border border-transparent bg-input/50 px-2.5 font-mono text-xs tabular-nums outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30';

/** A number box that lets you type freely and settles on a valid value on blur. */
export function NumberInput({
  id,
  value,
  min,
  max,
  step,
  unit,
  label,
  disabled,
  onChange,
  className,
}: {
  id?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  label?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (text: string) => {
    // Only passed through: `value` may be a rounded look at the real one, or
    // past the most that is typed here, as a crop leaves a length.
    if (draft === null) return;
    setDraft(null);
    const typed = Number(text);
    const n = Math.max(min, Math.min(max, typed));
    if (text.trim() === '' || !Number.isFinite(n) || typed === value) return;
    if (n !== value) onChange(n);
  };
  return (
    <span className={cn('relative flex items-center', className)}>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        aria-label={label}
        disabled={disabled}
        className={cn(
          inputClass,
          // The browser's arrows take the room of two digits, shown or not:
          // "-0.94" would read "-0.". The arrow keys step it all the same.
          '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none',
          unit && (unit.length > 1 ? 'pr-8' : 'pr-6'),
        )}
        value={draft ?? String(value)}
        min={min}
        max={max}
        step={step ?? 1}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          const n = Number(text);
          if (text.trim() !== '' && n >= min && n <= max) onChange(n);
        }}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit(event.currentTarget.value);
        }}
      />
      {unit ? (
        <span className="pointer-events-none absolute right-2.5 font-mono text-2xs text-muted-foreground">
          {unit}
        </span>
      ) : null}
    </span>
  );
}
