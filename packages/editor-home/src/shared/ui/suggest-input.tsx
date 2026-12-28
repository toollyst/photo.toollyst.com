'use client';

import { cn } from '@photo/editor';
import { inputClass } from '@photo/ui-fields';
import { type KeyboardEvent, useId, useState } from 'react';

/**
 * A field that goes on from what there is while something is typed: the
 * arrows go along what it offers, Enter takes one, or what was typed.
 */
export function SuggestInput({
  label,
  offers,
  placeholder,
  likeOf,
  onTake,
  takesOnLeave = false,
  hideLabel = false,
}: {
  label: string;
  /** What its offers are called. */
  offers: string;
  placeholder?: string;
  /** What to offer for what is typed. */
  likeOf: (typed: string) => readonly string[];
  /** What was typed, and the offer taken when one was. */
  onTake: (typed: string, offer: string | null) => void;
  /** Whether what is left typed is taken as the field is left. */
  takesOnLeave?: boolean;
  hideLabel?: boolean;
}) {
  const id = useId();
  const [typed, setTyped] = useState('');
  /** The offer the arrows are on; −1: none. */
  const [at, setAt] = useState(-1);
  const [isIn, setIsIn] = useState(false);
  const like = isIn ? likeOf(typed) : [];
  const type = (text: string) => {
    setTyped(text);
    setAt(-1);
  };
  const take = (offer: string | null) => {
    if (offer !== null || typed.trim()) onTake(typed, offer);
    type('');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // A Hangul letter still being put together is not the end of a word.
    if (event.nativeEvent.isComposing) return;
    const { key } = event;
    if ((key === 'ArrowDown' || key === 'ArrowUp') && like.length) {
      event.preventDefault();
      // Past either end: on no offer, then on from the other end.
      const count = like.length + 1;
      const way = key === 'ArrowDown' ? 1 : -1;
      setAt(((at + 1 + way + count) % count) - 1);
    } else if (key === 'Enter') {
      event.preventDefault();
      take(like[at] ?? null);
    } else if (key === 'Escape' && typed) {
      event.preventDefault();
      event.stopPropagation();
      type('');
    }
  };
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1">
      <label
        htmlFor={`${id}-input`}
        className={cn(
          'text-xs whitespace-nowrap text-muted-foreground',
          hideLabel && 'sr-only',
        )}
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={`${id}-input`}
          role="combobox"
          aria-expanded={like.length > 0}
          aria-controls={`${id}-like`}
          aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={placeholder}
          value={typed}
          onChange={(event) => type(event.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => setIsIn(true)}
          onBlur={() => {
            setIsIn(false);
            if (takesOnLeave) take(null);
            setAt(-1);
          }}
          className={cn(
            inputClass,
            'h-8 font-studio text-(length:--text-ui) pointer-coarse:h-11',
          )}
        />
        {like.length ? (
          <div
            id={`${id}-like`}
            role="listbox"
            aria-label={offers}
            className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-float"
          >
            {like.map((name, i) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents: the field has the keys
              <div
                key={name}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === at}
                tabIndex={-1}
                // The field keeps what is typed until this is pressed.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => take(name)}
                className={cn(
                  'cursor-default rounded-md px-2 py-1 text-(length:--text-ui) [overflow-wrap:anywhere] hover:bg-accent pointer-coarse:py-2.5',
                  i === at && 'bg-accent text-accent-foreground',
                )}
              >
                {name}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
