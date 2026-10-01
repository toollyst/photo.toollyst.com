import { useEffect, useState } from 'react';

/*
 * Lab mode shows the canvas engine behind the tools: raw layers in the tool
 * list and every layer prop in Settings. It is for building tools, not for
 * users. Turn it on with `?lab` in the URL and off with `?lab=0`.
 */

const KEY = 'toollyst:lab';

function readLabMode(): boolean {
  try {
    const param = new URLSearchParams(window.location.search).get('lab');
    if (param === '0') localStorage.removeItem(KEY);
    else if (param !== null) localStorage.setItem(KEY, '1');
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** False on the server and on first render, so static HTML never changes. */
export function useLabMode(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(readLabMode()), []);
  return on;
}
