'use client';

import { cn } from '@photo/editor';
import { Label } from '@photo/ui/components/label';
import { inputClass } from '@photo/ui-fields';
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
          type="number"
          inputMode="decimal"
          step="any"
          min={0}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          className={cn(
            inputClass,
            'disabled:opacity-50 aria-invalid:border-destructive max-sm:h-11 pointer-coarse:h-11',
            '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none',
            unit && 'pr-7',
          )}
          value={draft ?? (Number.isFinite(value) ? String(value) : '')}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            onChange(text.trim() === '' ? Number.NaN : Number(text));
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
