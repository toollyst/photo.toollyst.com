'use client';

import type { TextProp } from '@photo/engine';
import type { ClipboardEvent } from 'react';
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

/**
 * Pasted words go in as a whole (`setRangeText`), not through the browser's
 * editing, which takes time growing with the square of the lines: a pasted
 * sheet of 3,000 rows held the window for seconds (RT-153). The app's own
 * Undo takes it back.
 */
function pasteWhole(
  event: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  onChange: (value: string) => void,
) {
  const text = event.clipboardData.getData('text/plain');
  if (!text) return;
  event.preventDefault();
  const field = event.currentTarget;
  const room =
    field.maxLength >= 0 ? field.maxLength : Number.POSITIVE_INFINITY;
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  const kept = field.value.length - (end - start);
  field.setRangeText(
    text.slice(0, Math.max(0, room - kept)),
    start,
    end,
    'end',
  );
  onChange(field.value);
}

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
        onPaste={(event) => pasteWhole(event, onChange)}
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
      onPaste={(event) => pasteWhole(event, onChange)}
      className={cn(fieldClass, 'h-8')}
    />
  );
}
