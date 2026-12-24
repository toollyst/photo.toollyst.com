import type { AreaChange } from '@photo/doc';

/*
 * The pointer over the photo with an area tool: a cross, with what the next
 * shape does to what is selected beside it. White round black, so it shows
 * on any picture (a cursor is a picture of its own: no color of the app's).
 */

const MARKS: Record<AreaChange, string> = {
  replace: '',
  add: 'M22 18v8M18 22h8',
  subtract: 'M18 22h8',
  intersect: 'M19 19l6 6M25 19l-6 6',
};

const cursor = (change: AreaChange) => {
  const d = `M12 3v7M12 14v7M3 12h7M14 12h7${MARKS[change]}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" fill="none"><path d="${d}" stroke="white" stroke-width="3.5"/><path d="${d}" stroke="black" stroke-width="1.5"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, crosshair`;
};

export const CURSORS: Record<AreaChange, string> = {
  replace: cursor('replace'),
  add: cursor('add'),
  subtract: cursor('subtract'),
  intersect: cursor('intersect'),
};
