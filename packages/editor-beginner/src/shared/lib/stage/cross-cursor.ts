/**
 * The pointer over the photo with a tool that puts something there: a
 * cross, with what the next press does (`mark`, an SVG path about 22, 22)
 * beside it. White round black, so it shows on any picture (a cursor is a
 * picture of its own: no color of the app's).
 */
export const crossCursor = (mark = '') =>
  drawnCursor(`M12 3v7M12 14v7M3 12h7M14 12h7${mark}`, 'crosshair');

const drawnCursor = (d: string, otherwise: string) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" fill="none"><path d="${d}" stroke="white" stroke-width="3.5"/><path d="${d}" stroke="black" stroke-width="1.5"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, ${otherwise}`;
};

/** The pointer where a drag turns something: an arc with an arrow at each end. */
export const TURN_CURSOR = drawnCursor(
  'M4 14a8 8 0 0 1 16 0M1 11l3 3.5L7.5 11M16.5 11l3.5 3.5L23 11',
  'grab',
);
