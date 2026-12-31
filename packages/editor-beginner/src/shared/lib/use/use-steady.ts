import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * A handler that is the same one at every render and does what the last
 * render's would: a control given it isn't drawn again for a new closure
 * alone, while another value of the same form is dragged.
 */
export function useSteady<Args extends unknown[], Result>(
  does: (...args: Args) => Result,
): (...args: Args) => Result {
  const now = useRef(does);
  useLayoutEffect(() => {
    now.current = does;
  });
  return useCallback((...args: Args) => now.current(...args), []);
}
