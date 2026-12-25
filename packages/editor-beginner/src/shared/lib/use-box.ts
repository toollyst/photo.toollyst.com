import type { Size } from '@photo/engine';
import { type RefObject, useLayoutEffect, useState } from 'react';

/** How large an element is on the screen (CSS px), as it changes; null until it is laid out. */
export function useBox(ref: RefObject<HTMLElement | null>): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () =>
      setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}
