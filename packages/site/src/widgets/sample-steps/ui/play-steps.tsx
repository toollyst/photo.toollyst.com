'use client';

import { cn } from '@photo/ui/lib/utils';
import type { ReactNode } from 'react';

import { playSteps } from '../model/play';

/**
 * The way down to the steps that plays them from the first: a link (to
 * `#steps`), so without the page's script it still goes there. With it, the
 * steps scroll to their first card themselves (a jump to `#steps` would cut
 * that scroll short); the address says `#steps` all the same.
 */
export function PlaySteps({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    // biome-ignore lint/a11y/useValidAnchor: a way down to the steps that also plays them
    <a
      href="#steps"
      onClick={(event) => {
        // A new tab or window (⌘, Ctrl, Shift) is the link's own way.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        if (location.hash === '#steps')
          history.replaceState(null, '', '#steps');
        else history.pushState(null, '', '#steps');
        playSteps();
      }}
      className={cn(className)}
    >
      {children}
    </a>
  );
}
