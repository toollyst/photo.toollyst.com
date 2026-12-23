import { useSyncExternalStore } from 'react';

/** The screen's keyboard, in px: how much it covers, how much it leaves. */
export type KeyboardRoom = { covered: number; left: number };

const subscribe = (onChange: () => void) => {
  const view = window.visualViewport;
  view?.addEventListener('resize', onChange);
  view?.addEventListener('scroll', onChange);
  return () => {
    view?.removeEventListener('resize', onChange);
    view?.removeEventListener('scroll', onChange);
  };
};

/** `covered:left`, or '' with no keyboard up (a page zoomed in is none). */
function read(): string {
  const view = window.visualViewport;
  if (!view || Math.abs(view.scale - 1) > 0.01) return '';
  const covered = Math.round(window.innerHeight - view.height - view.offsetTop);
  // A browser's own bar folding away is no keyboard.
  return covered > 100 ? `${covered}:${Math.round(view.height)}` : '';
}

/**
 * What a phone's keyboard covers of the page's bottom, where a sheet is,
 * while it is up; null otherwise.
 */
export function useKeyboardRoom(): KeyboardRoom | null {
  const now = useSyncExternalStore(subscribe, read, () => '');
  if (!now) return null;
  const [covered, left] = now.split(':').map(Number);
  return { covered, left };
}
