import { useSyncExternalStore } from 'react';

const FINGER = '(pointer: coarse)';

const watch = (changed: () => void) => {
  const query = window.matchMedia(FINGER);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};

/** Whether the screen is pressed with fingers: what is pressed is 44 px there. */
export const useFinger = (): boolean =>
  useSyncExternalStore(
    watch,
    () => window.matchMedia(FINGER).matches,
    () => false,
  );
