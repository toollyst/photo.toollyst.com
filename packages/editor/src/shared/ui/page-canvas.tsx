'use client';

import { useLayoutEffect, useRef } from 'react';

import { cn } from '../lib/utils';

/** A picture drawn on the page as it is, the one before in its place till it is there. */
export function PageCanvas({
  picture,
  className,
  turned = 0,
}: {
  picture: ImageBitmap | null;
  className?: string;
  /** Degrees it is shown turned by, till one drawn so is there. */
  turned?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || !picture) return;
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext('2d')?.drawImage(picture, 0, 0);
  }, [picture]);
  return (
    <canvas
      ref={ref}
      className={cn('block', className)}
      style={turned ? { rotate: `${turned}deg` } : undefined}
    />
  );
}
