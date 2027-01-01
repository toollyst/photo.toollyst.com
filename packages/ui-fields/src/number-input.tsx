'use client';

import { cn } from '@photo/ui/lib/utils';
import { useState } from 'react';

import { counted } from './counted';

/** The look of a small text or number box in a form. */
export const inputClass =
  'h-8 w-full min-w-0 rounded-xl border border-transparent bg-input/50 px-2.5 font-mono text-xs tabular-nums outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30';

/** So many places after the point as a step has, and no noise past them. */
const tidy = (value: number) => Number(value.toFixed(6));

/**
 * A number box that lets you type freely, a sum too ("1200/2", "+20"), and
 * settles on a valid value on Enter or blur; what can't be read changes
 * nothing. The arrow keys step it, ten at a time with Shift.
 */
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
  /** What was there before this was typed: "+20" and "50%" go on from that, not from what is on the way. */
  const [from, setFrom] = useState(value);
  /** Its own unit said again after the number ("30%" of a field in %). */
  const own = (n: number, said: string) =>
    said === unit?.toLowerCase() ? n : null;
  const commit = (text: string) => {
    // Only passed through: `value` may be a rounded look at the real one, or
    // past the most that is typed here, as a crop leaves a length.
    if (draft === null) return;
    setDraft(null);
    const typed = counted(text, from, own);
    if (typed === null || typed === value) return;
    const n = Math.max(min, Math.min(max, typed));
    if (n !== value) onChange(n);
  };
  return (
    <span className={cn('relative flex items-center', className)}>
      <input
        id={id}
        // Not a number field: that takes no sum.
        type="text"
        role="spinbutton"
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        disabled={disabled}
        className={cn(inputClass, unit && (unit.length > 1 ? 'pr-8' : 'pr-6'))}
        value={draft ?? String(value)}
        onChange={(event) => {
          const text = event.target.value;
          if (draft === null) setFrom(value);
          setDraft(text);
          // A number alone is seen as it is typed; a sum once it is whole.
          const n = /^\s*-?[\d.]+\s*$/.test(text) ? Number(text) : Number.NaN;
          if (n >= min && n <= max) onChange(n);
        }}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit(event.currentTarget.value);
          const way = { ArrowUp: 1, ArrowDown: -1 }[event.key];
          if (!way) return;
          event.preventDefault();
          const now =
            draft === null ? value : (counted(draft, from, own) ?? value);
          const by = way * (step ?? 1) * (event.shiftKey ? 10 : 1);
          const n = Math.max(min, Math.min(max, tidy(now + by)));
          setDraft(null);
          if (n !== value) onChange(n);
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
