import { useSyncExternalStore } from 'react';

/**
 * Where the studio lays itself out for a phone: narrower than Tailwind's
 * `sm` (640 px). The `max-sm:` variant is the same line in CSS; this is for
 * what changes its structure (a sheet from the bottom for a popover, the
 * layers as a strip), not only its style.
 */
const PHONE = '(max-width: 639.98px)';

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** Whether it is now, for what happens once; with no window, it isn't. */
export const isPhone = () =>
  typeof window !== 'undefined' && window.matchMedia(PHONE).matches;

/**
 * Whether the window is phone-sized. False in static HTML: the studio's
 * screens draw only once a photo opens, in the browser.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, isPhone, () => false);
}
