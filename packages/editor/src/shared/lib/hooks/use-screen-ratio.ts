import { useSyncExternalStore } from 'react';

/** How many of the screen's pixels are one CSS pixel now: the browser's own zoom counts too. */
export const screenRatio = () => window.devicePixelRatio || 1;

/** Hears when it changes: the window went to another screen, or the browser was zoomed. */
function listen(changed: () => void) {
  let left: AbortController | null = null;
  // The query is of the ratio there is: once it no longer holds, another is asked.
  const ask = () => {
    left?.abort();
    left = new AbortController();
    const { signal } = left;
    const again = () => {
      ask();
      changed();
    };
    const query = window.matchMedia(`(resolution: ${screenRatio()}dppx)`);
    query.addEventListener('change', again, { signal });
  };
  ask();
  // A ratio the query's text doesn't hold to the last digit is never left.
  window.addEventListener('resize', changed);
  return () => {
    left?.abort();
    window.removeEventListener('resize', changed);
  };
}

/** `screenRatio`, anew as it changes: what is drawn for the screen's pixels is drawn again. */
export const useScreenRatio = () =>
  useSyncExternalStore(listen, screenRatio, () => 1);
