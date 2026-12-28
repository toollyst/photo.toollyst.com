'use client';

import { useLayoutEffect, useRef } from 'react';

import { cn } from '../../../shared/lib/utils';

/** A picture drawn on the page as it is, the one before in its place till it is there. */
export function PageCanvas({
  picture,
  className,
}: {
  picture: ImageBitmap | null;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || !picture) return;
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext('2d')?.drawImage(picture, 0, 0);
  }, [picture]);
  return <canvas ref={ref} className={cn('block', className)} />;
}
