'use client';

import { cn } from '@photo/editor';
import type { ComponentProps } from 'react';

import { BarTile } from '../../../shared/ui/glass';

/** A tile of the letters', as big under a finger as one needs. */
export const Tile = ({
  className,
  ...props
}: ComponentProps<typeof BarTile>) => (
  <BarTile className={cn('pointer-coarse:size-11', className)} {...props} />
);
