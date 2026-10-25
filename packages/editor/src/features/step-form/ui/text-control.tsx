'use client';

import type { TextProp } from '@photo/engine';
import { useT } from '../../../shared/i18n';

import { cn } from '../../../shared/lib/utils';

type TextControlProps = {
  id: string;
  spec: TextProp;
  value: string;
  onChange: (value: string) => void;
};

const fieldClass =
  'w-full min-w-0 rounded-xl border border-transparent bg-input/50 px-2.5 text-sm outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30';

/** A text box for text props; multi-line props get a textarea. */
export function TextControl({ id, spec, value, onChange }: TextControlProps) {
  const t = useT();
  const placeholder = spec.placeholder ? t(spec.placeholder) : undefined;
  // A text with no most (`Infinity`) takes any length.
  const maxLength = Number.isFinite(spec.maxLength)
    ? spec.maxLength
    : undefined;
  if (spec.multiline) {
    return (
      <textarea
        id={id}
        rows={2}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          fieldClass,
          // Grows with what it holds up to 40% of the screen, then
          // scrolls inside: a pasted sheet of any length (RT-153).
          'field-sizing-content min-h-16 max-h-[40vh] resize-none overflow-y-auto py-2 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent',
        )}
      />
    );
  }
  return (
    <input
      id={id}
      type="text"
      value={value}
      maxLength={maxLength}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className={cn(fieldClass, 'h-8')}
    />
  );
}
