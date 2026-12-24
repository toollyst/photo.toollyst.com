import { useSyncExternalStore } from 'react';

/**
 * How the editor lays itself out, by the window's size alone: a `phone`
 * (under 640 px wide), `upright` (taller than wide, 900 px at the least: a
 * tablet held up), else `wide`, with the column on the right.
 */
export type Layout = 'phone' | 'upright' | 'wide';

export const layoutOf = (width: number, height: number): Layout =>
  width < 640 ? 'phone' : height > width && height >= 900 ? 'upright' : 'wide';

/** The window's size, changing with it. */
const subscribe = (onChange: () => void) => {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
};

/** The editor draws only in the browser, once a photo is open. */
export const useLayout = (): Layout =>
  useSyncExternalStore(
    subscribe,
    () => layoutOf(window.innerWidth, window.innerHeight),
    () => 'wide',
  );

export const useWindowWidth = (): number =>
  useSyncExternalStore(
    subscribe,
    () => window.innerWidth,
    () => 1280,
  );

export const useWindowHeight = (): number =>
  useSyncExternalStore(
    subscribe,
    () => window.innerHeight,
    () => 800,
  );
