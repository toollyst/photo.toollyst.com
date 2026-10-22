'use client';

import { cn } from '@photo/ui/lib/utils';
import { type ReactNode, useState } from 'react';

/**
 * The two ways in. On a phone one at a time, picked above them (both are in
 * the page's HTML); on wider pages side by side.
 */
export function WaysSwitch({
  label,
  hand,
  say,
}: {
  /** The group's name, and each way's name on its button. */
  label: string;
  hand: { name: ReactNode; body: ReactNode };
  say: { name: ReactNode; body: ReactNode };
}) {
  const [saying, setSaying] = useState(false);
  const pick =
    'h-11 rounded-xl text-[15px] whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/40 aria-pressed:bg-background aria-pressed:shadow-sm';
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      <fieldset
        aria-label={label}
        className="m-0 grid min-w-0 grid-cols-2 rounded-2xl border-0 bg-muted p-1 sm:hidden"
      >
        <button
          type="button"
          aria-pressed={!saying}
          onClick={() => setSaying(false)}
          className={pick}
        >
          {hand.name}
        </button>
        <button
          type="button"
          aria-pressed={saying}
          onClick={() => setSaying(true)}
          className={pick}
        >
          {say.name}
        </button>
      </fieldset>
      <div className={cn('min-w-0', saying && 'max-sm:hidden')}>
        {hand.body}
      </div>
      <div className={cn('min-w-0', !saying && 'max-sm:hidden')}>
        {say.body}
      </div>
    </div>
  );
}
