import { useEffect, useState } from 'react';

/**
 * True while `on`, and for `ms` after it turns off: long enough for what
 * it shows to settle before it goes.
 */
export function useLinger(on: boolean, ms: number) {
  const [lingering, setLingering] = useState(on);
  // Turning on shows at once, during render.
  if (on && !lingering) setLingering(true);
  useEffect(() => {
    if (on) return;
    const timer = setTimeout(() => setLingering(false), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return on || lingering;
}
