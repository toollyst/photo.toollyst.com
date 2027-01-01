'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';

/** A picture drawn for the stage, and what of it is kept with it. */
type Drawn = { picture: ImageBitmap };

/**
 * A picture of what a photo would be, drawn again as it changes: one at a
 * time, and of those that wait only the last; the one before stays until
 * the next is there. `of` says what it is a picture of: another is dropped,
 * and null asks for none. `as` is whatever it is drawn from: another is
 * another picture. It closes what it was given.
 */
export function useSoonPicture<T extends Drawn>(
  of: string | null,
  as: readonly unknown[],
  draw: (wanted: () => boolean) => Promise<T | null>,
): T | null {
  const [drawn, setDrawn] = useState<{ of: string; made: T } | null>(null);
  const work = useRef<{ busy: boolean; next: (() => Promise<void>) | null }>({
    busy: false,
    next: null,
  });
  /** What is asked for: a picture of anything else is dropped. */
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    wanted.current = of;
    return () => {
      wanted.current = null;
    };
  }, [of]);

  const drawNow = useEffectEvent(draw);
  // biome-ignore lint/correctness/useExhaustiveDependencies: what it is drawn from, whichever that is
  useEffect(() => {
    if (!of) return;
    const isWanted = () => wanted.current === of;
    const queue = work.current;
    queue.next = async () => {
      const made = await drawNow(isWanted);
      if (!made) return;
      if (!isWanted()) {
        made.picture.close();
        return;
      }
      setDrawn((before) => {
        before?.made.picture.close();
        return { of, made };
      });
    };
    const run = async () => {
      if (queue.busy) return;
      queue.busy = true;
      try {
        while (queue.next) {
          const next = queue.next;
          queue.next = null;
          await next().catch((error: unknown) => console.warn(error));
        }
      } finally {
        queue.busy = false;
      }
    };
    void run();
  }, [of, ...as]);

  // Done: nothing of it is kept.
  useEffect(() => {
    if (of) return;
    setDrawn((before) => {
      before?.made.picture.close();
      return null;
    });
  }, [of]);

  return of && drawn?.of === of ? drawn.made : null;
}
