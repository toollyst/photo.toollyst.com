'use client';

import type { ComponentProps } from 'react';

import { cn } from '../../lib/utils';

/** One color to press, by its name; `global`: what it is put on follows it. */
export function ColorSwatchButton({
  color,
  label,
  selected,
  global = false,
  className,
  ...props
}: Omit<ComponentProps<'button'>, 'color'> & {
  color: string;
  label: string;
  selected: boolean;
  global?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      title={label}
      style={{ background: color }}
      className={cn(
        'relative size-6 shrink-0 cursor-pointer rounded-lg ring-1 ring-foreground/15 outline-none ring-inset focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:size-11',
        selected &&
          'shadow-[0_0_0_2px_var(--popover),0_0_0_3.5px_var(--brand)]',
        className,
      )}
      {...props}
    >
      {global ? (
        <span
          aria-hidden="true"
          className="absolute right-0 bottom-0 size-2.5 rounded-tl-md rounded-br-lg border border-foreground/40 bg-background"
        />
      ) : null}
    </button>
  );
}
