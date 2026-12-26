import type { StageArea, StageBox } from './view';

/*
 * Where the stage's picture falls on the screen's own pixels. A browser
 * puts a box laid out between them on whole ones, from the nearest to where
 * it begins to the nearest to where it ends; what is drawn in it is sharp
 * where that is as many as it has, and begins on one of the picture's.
 * Places are of the page, in CSS pixels, `ratio` of the screen's to one.
 */

/** A browser lays out by 1/64 px and cuts off what is a hair less: less than half of that. */
export const HAIR = 1 / 1024;

/**
 * The pixel of the screen the browser puts a place on, of the page in CSS
 * px: the later of two as near, though read from the page it is a hair less.
 */
export const pixelAt = (at: number, ratio: number) =>
  Math.round(at * ratio + HAIR);

/** How many of the screen's pixels what is `long` from `start` is put on. */
export const pixelsFrom = (start: number, long: number, ratio: number) =>
  Math.max(1, pixelAt(start + long, ratio) - pixelAt(start, ratio));

/** Where the stage is on the page. */
export type Origin = { left: number; top: number };

/** A box of the stage moved to begin on whole pixels of the screen, less than one away. */
export function onPixels(
  box: StageBox,
  { left, top }: Origin,
  ratio: number,
): StageBox {
  return {
    ...box,
    left: pixelAt(left + box.left, ratio) / ratio - left,
    top: pixelAt(top + box.top, ratio) / ratio - top,
  };
}

/** A side of the stage out to whole pixels of the screen: what is cut by it is drawn as far as those go. */
export function outToPixels(
  { left, top, width, height }: StageArea,
  origin: Origin,
  ratio: number,
): StageArea {
  const along = (start: number, long: number, from: number) => {
    const first = Math.floor((from + start) * ratio + HAIR) / ratio - from;
    const last = Math.ceil((from + start + long) * ratio - HAIR) / ratio - from;
    return [first, last - first] as const;
  };
  const [x, wide] = along(left, width, origin.left);
  const [y, high] = along(top, height, origin.top);
  return { left: x, top: y, width: wide, height: high };
}
