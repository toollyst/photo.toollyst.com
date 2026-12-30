'use client';

import { Slider } from '@photo/ui/components/slider';
import { type ComponentProps, useId } from 'react';

/**
 * A slider whose handle has a name of its own. shadcn's names only the
 * group round it (`aria-label`), and the keyboard lands on the handle.
 */
export function ValueSlider({
  id,
  'aria-label': label,
  'aria-labelledby': labelledBy,
  ...props
}: ComponentProps<typeof Slider>) {
  const own = useId();
  const root = id ?? own;
  return (
    <Slider
      {...props}
      id={root}
      aria-label={label}
      // The handle takes its name from what this points at: the group itself.
      aria-labelledby={labelledBy ?? (label ? root : undefined)}
    />
  );
}
