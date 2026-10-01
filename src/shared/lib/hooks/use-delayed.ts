import { useEffect, useState } from 'react';

/**
 * `on`, but only once it has stayed on for `delay` ms. Work that is done
 * quickly never shows its spinner, so quick edits don't make the page blink.
 */
export function useDelayed(on: boolean, delay = 400): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) {
      setLate(false);
      return;
    }
    const timer = setTimeout(() => setLate(true), delay);
    return () => clearTimeout(timer);
  }, [on, delay]);
  return on && late;
}
