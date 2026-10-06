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
  if (spec.multiline) {
    return (
      <textarea
        id={id}
        rows={2}
        value={value}
        maxLength={spec.maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          fieldClass,
          'field-sizing-content min-h-16 resize-none py-2',
        )}
      />
    );
  }
  return (
    <input
      id={id}
      type="text"
      value={value}
      maxLength={spec.maxLength}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className={cn(fieldClass, 'h-8')}
    />
  );
}
