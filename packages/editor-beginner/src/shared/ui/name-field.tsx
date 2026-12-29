'use client';

import { cn } from '@photo/editor';
import { inputClass } from '@photo/ui-fields';
import { useState } from 'react';

/** A name someone gives, kept as they leave it or press Enter; none is no name, and the one it had comes back. */
export function NameField({
  label,
  value,
  empty = false,
  onChange,
  className,
}: {
  label: string;
  value: string;
  /** It may have none. */
  empty?: boolean;
  onChange: (value: string) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const keep = () => {
    const name = draft?.trim();
    setDraft(null);
    if (name !== undefined && name !== value && (name || empty)) onChange(name);
  };
  return (
    <input
      aria-label={label}
      placeholder={label}
      className={cn(
        inputClass,
        'min-w-0 flex-1 pointer-coarse:h-11',
        className,
      )}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={keep}
      onKeyDown={(event) => {
        if (event.key === 'Enter') keep();
        else if (event.key === 'Escape') setDraft(null);
      }}
    />
  );
}
