'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';

/** What stays on top of a list in the column while it scrolls under it, to the column's edges. */
export function Stuck({
  onHeight,
  children,
}: {
  /** Told how tall it is, in px. */
  onHeight: (height: number) => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => onHeight(element.offsetHeight));
    observer.observe(element);
    onHeight(element.offsetHeight);
    return () => observer.disconnect();
  }, [onHeight]);
  return (
    <div
      ref={box}
      className="sticky -top-1 z-20 -mt-1 -mr-4 -ml-4 grid grid-cols-1 gap-2 bg-sidebar pt-1 pr-4 pb-2 pl-4"
    >
      {children}
    </div>
  );
}
