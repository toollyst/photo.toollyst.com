'use client';

import { cn } from '@photo/editor';
import { counted, type UnitOf } from '@photo/ui-fields';
import { useState } from 'react';

/**
 * A number typed whole before it does anything: Enter, or leaving it, sets
 * it; Escape leaves it as it was; a small sum ("+20", "*2") is counted. For what each number on the way would
 * change for good (a size scaled to 1 pixel on the way to 1200).
 */
export function SettledNumber({
  label,
  mark,
  value,
  open = false,
  min,
  max,
  step = 1,
  read,
  unitOf,
  onChange,
  className,
}: {
  label: string;
  /** What stands in it before the number. */
  mark: string;
  /** Null: there is none, and none can be set but where it is `open`. */
  value: number | null;
  /** Without a value one can still be set: those there are differ. */
  open?: boolean;
  min: number;
  max: number;
  /** What an arrow key adds, ten of it with Shift. */
  step?: number;
  /** Reads the whole of what no number and no sum says (5'7"), first. */
  read?: (text: string) => number | null;
  /** What a number said with a unit ("20mm") is in the field's own. */
  unitOf?: UnitOf;
  onChange: (value: number) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const settle = (text: string) => {
    setDraft(null);
    const next = read?.(text) ?? counted(text, value ?? 0, unitOf);
    if (next === null) return;
    const kept = Math.min(max, Math.max(min, next));
    if (kept !== value) onChange(kept);
  };
  return (
    <span className={cn('relative flex min-w-0 items-center', className)}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1.5 text-2xs text-muted-foreground"
      >
        {mark}
      </span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        disabled={value === null && !open}
        value={draft ?? (value === null ? '' : String(value))}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => draft !== null && settle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') settle(event.currentTarget.value);
          if (event.key === 'Escape' && draft !== null) {
            event.stopPropagation();
            setDraft(null);
          }
          const way = { ArrowUp: 1, ArrowDown: -1 }[event.key];
          if (!way || value === null) return;
          event.preventDefault();
          settle(
            String(
              Number(
                (
                  Number(event.currentTarget.value) +
                  way * step * (event.shiftKey ? 10 : 1)
                ).toFixed(4),
              ),
            ),
          );
        }}
        className="h-7 w-full min-w-0 rounded-md border border-transparent bg-input/50 pr-0.5 pl-4.5 font-mono text-2xs tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-50 pointer-coarse:h-11"
      />
    </span>
  );
}
