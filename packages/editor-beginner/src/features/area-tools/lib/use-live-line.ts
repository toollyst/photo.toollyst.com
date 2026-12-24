import { useLayoutEffect, useMemo, useRef } from 'react';

import { LiveLine } from './live-line';

/** The line that follows the hand, in the `<svg>` the ref is on. */
export function useLiveLine() {
  const within = useRef<SVGSVGElement>(null);
  const line = useRef<LiveLine | null>(null);
  useLayoutEffect(() => {
    if (!within.current) return;
    const made = new LiveLine(within.current);
    line.current = made;
    return () => {
      made.clear();
      line.current = null;
    };
  }, []);
  return useMemo(() => ({ within, line }), []);
}
