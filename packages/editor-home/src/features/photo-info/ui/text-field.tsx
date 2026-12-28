'use client';

import type { SharedText } from '@photo/doc';
import { cn, useT } from '@photo/editor';
import { inputClass } from '@photo/ui-fields';
import { type KeyboardEvent, useId, useState } from 'react';

/**
 * A text said of the photos chosen, kept as the field is left. Several that
 * differ say so and stay as they are until something is typed.
 */
export function TextField({
  label,
  text,
  inFile,
  lines,
  onSay,
}: {
  label: string;
  text: SharedText;
  /** What the file says, while the person says nothing. */
  inFile?: string;
  /** Whether it may have several lines. */
  lines?: boolean;
  onSay: (value: string | null) => void;
}) {
  const t = useT();
  const id = useId();
  /** Null: nothing is being typed. */
  const [draft, setDraft] = useState<string | null>(null);
  const now = text.value ?? '';
  const keep = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft.trim() !== now) onSay(draft.trim() || null);
  };
  const props = {
    id,
    value: draft ?? now,
    placeholder: text.mixed ? t('They differ') : inFile,
    onBlur: keep,
    onKeyDown: (
      event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === 'Enter' && !(lines && event.shiftKey)) {
        event.preventDefault();
        keep();
      } else if (event.key === 'Escape' && draft !== null) {
        event.preventDefault();
        event.stopPropagation();
        setDraft(null);
      }
    },
  };
  const look = cn(inputClass, 'font-studio text-(length:--text-ui)');
  return (
    <div className="grid grid-cols-1 gap-1">
      <label
        htmlFor={id}
        className="text-xs whitespace-nowrap text-muted-foreground"
      >
        {label}
      </label>
      {lines ? (
        <textarea
          {...props}
          rows={2}
          onChange={(event) => setDraft(event.target.value)}
          className={cn(
            look,
            'h-auto max-h-48 min-h-14 resize-none scrollbar-thin py-1.5 [field-sizing:content] scrollbar-thumb-border scrollbar-track-transparent',
          )}
        />
      ) : (
        <input
          {...props}
          type="text"
          onChange={(event) => setDraft(event.target.value)}
          className={cn(look, 'pointer-coarse:h-11')}
        />
      )}
    </div>
  );
}
