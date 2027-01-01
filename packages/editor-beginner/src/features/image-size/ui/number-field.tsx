'use client';

import { cn } from '@photo/editor';
import { Label } from '@photo/ui/components/label';
import { counted, inputClass } from '@photo/ui-fields';
import { useId, useState } from 'react';

/**
 * A number that may be left empty while another is typed: empty is NaN,
 * for the screen to say why it can't go on, never the last number back.
 */
export function NumberField({
  label,
  value,
  unit,
  disabled,
  invalid,
  className,
  onChange,
}: {
  label: string;
  /** NaN shows empty. */
  value: number;
  unit?: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  // What is typed stays as typed until the field is left.
  const [draft, setDraft] = useState<string | null>(null);
  /** What was there as it was entered: "+20" goes on from that, not from itself. */
  const [from, setFrom] = useState(value);
  return (
    <div className={cn('grid min-w-0 gap-1.5', className)}>
      <Label
        htmlFor={id}
        className="text-xs font-normal whitespace-nowrap text-muted-foreground"
      >
        {label}
      </Label>
      <span className="relative flex items-center">
        <input
          id={id}
          type="text"
          role="spinbutton"
          aria-valuenow={Number.isFinite(value) ? value : undefined}
          aria-valuemin={0}
          inputMode="decimal"
          autoComplete="off"
          onFocus={() => setFrom(value)}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          className={cn(
            inputClass,
            'disabled:opacity-50 aria-invalid:border-destructive max-sm:h-11 pointer-coarse:h-11',
            unit && 'pr-7',
          )}
          value={draft ?? (Number.isFinite(value) ? String(value) : '')}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            onChange(counted(text, from) ?? Number.NaN);
          }}
          onBlur={() => setDraft(null)}
        />
        {unit ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 font-mono text-2xs text-muted-foreground"
          >
            {unit}
          </span>
        ) : null}
      </span>
    </div>
  );
}
