'use client';

import { cn } from '@photo/editor';
import { inputClass } from '@photo/ui-fields';
import { useEffect, useRef, useState } from 'react';

/** A name someone gives, kept as they leave it or press Enter; none is no name, and the one it had comes back. */
export function NameField({
  label,
  value,
  empty = false,
  onChange,
  onDone,
  className,
}: {
  label: string;
  value: string;
  /** It may have none. */
  empty?: boolean;
  onChange: (value: string) => void;
  /** Asked for where something else stood: it has the keyboard, and is over once left. */
  onDone?: () => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const keep = () => {
    const name = draft?.trim();
    setDraft(null);
    if (name !== undefined && name !== value && (name || empty)) onChange(name);
    onDone?.();
  };
  const field = useRef<HTMLInputElement>(null);
  const asked = !!onDone;
  useEffect(() => {
    if (!asked) return;
    // After the menu it was asked for in gave the keyboard back.
    const soon = requestAnimationFrame(() => field.current?.select());
    return () => cancelAnimationFrame(soon);
  }, [asked]);
  return (
    <input
      aria-label={label}
      placeholder={label}
      className={cn(
        inputClass,
        'min-w-0 flex-1 pointer-coarse:h-11',
        className,
      )}
      ref={field}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={keep}
      onKeyDown={(event) => {
        // Enter and Escape are the letter being put together's (Korean).
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') keep();
        else if (event.key === 'Escape') {
          setDraft(null);
          if (!onDone) return;
          event.stopPropagation();
          onDone();
        }
      }}
    />
  );
}
