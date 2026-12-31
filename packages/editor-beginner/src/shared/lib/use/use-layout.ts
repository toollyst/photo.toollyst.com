import { useSyncExternalStore } from 'react';

/**
 * How the editor lays itself out, by the window's size alone: a `phone`
 * (under 640 px wide), `upright` (taller than wide, 900 px at the least: a
 * tablet held up), else `wide`, with the column on the right.
 */
export type Layout = 'phone' | 'upright' | 'wide';

export const layoutOf = (width: number, height: number): Layout =>
  width < 640 ? 'phone' : height > width && height >= 900 ? 'upright' : 'wide';

/**
 * The window's size, read once until it changes: reading it lays the page
 * out, and every part drawn asks for it.
 */
let size: { width: number; height: number } | null = null;
let heard = false;

function windowSize() {
  if (!heard) {
    heard = true;
    // Before those that draw by it, who listen once they are drawn.
    window.addEventListener('resize', () => {
      size = null;
    });
  }
  size ??= { width: window.innerWidth, height: window.innerHeight };
  return size;
}

const subscribe = (onChange: () => void) => {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
};

/** The editor draws only in the browser, once a photo is open. */
export const useLayout = (): Layout =>
  useSyncExternalStore(
    subscribe,
    () => layoutOf(windowSize().width, windowSize().height),
    () => 'wide',
  );

export const useWindowWidth = (): number =>
  useSyncExternalStore(
    subscribe,
    () => windowSize().width,
    () => 1280,
  );

export const useWindowHeight = (): number =>
  useSyncExternalStore(
    subscribe,
    () => windowSize().height,
    () => 800,
  );
