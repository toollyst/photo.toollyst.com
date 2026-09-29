/*
 * Whether history was on last time, remembered in localStorage so the first
 * paint can show the right icon and status before OPFS is checked. An inline
 * script copies it to <html data-history>; CSS picks what to show from it.
 * While saved photos load, <html data-history-restoring> is set as well.
 */

const HINT_KEY = 'photo-history';

export type HistoryHint = 'on' | 'off' | 'unavailable';

export function setHistoryHint(hint: HistoryHint): void {
  try {
    localStorage.setItem(HINT_KEY, hint);
  } catch {
    // Storage can be blocked; the attribute below still updates the page.
  }
  const root = document.documentElement;
  root.setAttribute('data-history', hint);
  root.removeAttribute('data-history-restoring');
}

export const historyBootScript = `(function(){try{var h=localStorage.getItem(${JSON.stringify(HINT_KEY)});if(h==='on'||h==='off'||h==='unavailable'){var r=document.documentElement;r.setAttribute('data-history',h);if(h==='on')r.setAttribute('data-history-restoring','')}}catch(e){}})();`;
