/**
 * The pointer over the photo with a tool that puts something there: a
 * cross, with what the next press does (`mark`, an SVG path about 22, 22)
 * beside it. White round black, so it shows on any picture (a cursor is a
 * picture of its own: no color of the app's).
 */
export const crossCursor = (mark = '') => {
  const d = `M12 3v7M12 14v7M3 12h7M14 12h7${mark}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" fill="none"><path d="${d}" stroke="white" stroke-width="3.5"/><path d="${d}" stroke="black" stroke-width="1.5"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, crosshair`;
};
