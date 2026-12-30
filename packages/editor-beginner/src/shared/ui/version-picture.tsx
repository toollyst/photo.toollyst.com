'use client';

import { cn } from '@photo/editor';
import { useLayoutEffect, useRef } from 'react';

/** A picture in the box it is given, whole or filling it. */
export function VersionPicture({
  picture,
  className,
}: {
  picture: ImageBitmap;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!canvas.current) return;
    canvas.current.width = picture.width;
    canvas.current.height = picture.height;
    canvas.current.getContext('2d')?.drawImage(picture, 0, 0);
  }, [picture]);
  return (
    <canvas
      ref={canvas}
      data-version-picture
      className={cn('size-full', className)}
    />
  );
}
