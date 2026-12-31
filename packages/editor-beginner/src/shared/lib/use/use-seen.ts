import { type RefObject, useEffect, useState } from 'react';

/** Whether any of an element shows: not scrolled away in what holds it. */
export function useSeen(part: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = part.current;
    if (!element) return;
    const watcher = new IntersectionObserver((entries) => {
      setSeen(entries.at(-1)?.isIntersecting ?? false);
    });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [part]);
  return seen;
}
