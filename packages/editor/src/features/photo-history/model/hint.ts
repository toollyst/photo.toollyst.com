import { settings } from '../../../shared/platform';

/*
 * Whether history was on last time, remembered in localStorage so the first
 * paint can show the right icon and status before OPFS is checked. An inline
 * script copies it to <html data-history>; CSS picks what to show from it.
 * While saved photos load, <html data-history-restoring> is set as well.
 */

const HINT_KEY = 'photo-history';
/** Set when the saved workspace had a photo open, so the canvas waits for it. */
const ACTIVE_KEY = 'photo-history-active';

export type HistoryHint = 'on' | 'off' | 'unavailable';

export function setHistoryHint(hint: HistoryHint): void {
  try {
    settings().set(HINT_KEY, hint);
  } catch {
    // Storage can be blocked; the attribute below still updates the page.
  }
  const root = document.documentElement;
  root.setAttribute('data-history', hint);
  root.removeAttribute('data-history-restoring');
  root.removeAttribute('data-history-restoring-canvas');
}

/** Remembers whether a photo tab is active, for the next visit's first paint. */
export function setActivePhotoHint(active: boolean): void {
  try {
    if (active) settings().set(ACTIVE_KEY, '1');
    else settings().remove(ACTIVE_KEY);
  } catch {
    // Without it, the Start page shows until the photo is restored.
  }
}

export const historyBootScript = `(function(){try{var h=localStorage.getItem(${JSON.stringify(HINT_KEY)});if(h==='on'||h==='off'||h==='unavailable'){var r=document.documentElement;r.setAttribute('data-history',h);if(h==='on'){r.setAttribute('data-history-restoring','');if(localStorage.getItem(${JSON.stringify(ACTIVE_KEY)})==='1')r.setAttribute('data-history-restoring-canvas','')}}}catch(e){}})();`;
