'use client';

import { cn } from '@photo/ui/lib/utils';
import type { ReactNode } from 'react';

import { playSteps } from '../model/play';

/**
 * The way down to the steps that plays them from the first: a link (to
 * `#steps`), so without the page's script it still goes there.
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
    <a href="#steps" onClick={playSteps} className={cn(className)}>
      {children}
    </a>
  );
}
