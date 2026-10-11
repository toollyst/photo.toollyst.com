'use client';

import { cn } from '@photo/editor';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';

/**
 * What shows only while it means something: it grows in on a spring, past
 * its height and back, and folds away quickly. Its height is measured so the
 * spring can pass it; on the first paint it is simply there or not.
 */
export function Reveal({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  useLayoutEffect(() => {
    const content = inner.current;
    if (!content) return;
    const measure = () => setHeight(content.offsetHeight);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(content);
    // Only what changes after the first paint moves.
    const frame = requestAnimationFrame(() => setMoving(true));
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  const motion = open ? 'duration-600 ease-spring' : 'duration-200 ease-out';
  return (
    <div
      inert={!open}
      aria-hidden={!open}
      style={{ height: open ? (height ?? 'auto') : 0 }}
      className={cn(
        'overflow-y-clip',
        moving && `transition-[height] motion-reduce:transition-none ${motion}`,
      )}
    >
      <div
        ref={inner}
        className={cn(
          'origin-top',
          moving &&
            `transition-[opacity,translate,scale] motion-reduce:transition-none ${motion}`,
          !open && 'translate-y-2 scale-95 opacity-0',
        )}
      >
        {children}
      </div>
    </div>
  );
}
