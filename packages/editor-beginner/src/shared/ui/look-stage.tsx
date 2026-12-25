'use client';

import { cn } from '@photo/editor';
import { useLayoutEffect, useRef, useState } from 'react';

import { endLooks, watchLooks } from '../model/looks';

/**
 * The photo as what is looked at would make it, over the photo itself: the
 * last picture stays until the next is there, so nothing blinks, and it
 * goes the moment nothing is looked at. Presses go through it to the photo.
 */
export function LookStage({ photoId }: { photoId: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState<string | null>(null);
  useLayoutEffect(() => {
    const stop = watchLooks(photoId, (picture, key) => {
      if (picture) {
        canvas.current
          ?.getContext('bitmaprenderer')
          ?.transferFromImageBitmap(picture);
      }
      setShown(key);
    });
    return () => {
      stop();
      // Another photo is shown: back on this one, nothing is looked at.
      endLooks(photoId);
    };
  }, [photoId]);
  return (
    <canvas
      ref={canvas}
      data-look={shown ?? undefined}
      className={cn(
        'pointer-events-none absolute inset-0 size-full',
        shown === null && 'invisible',
      )}
    />
  );
}
