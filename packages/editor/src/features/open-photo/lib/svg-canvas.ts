import { MAX_CANVAS, type Size } from '@photo/engine';

/** A drawing smaller than this on its long side opens bigger: vectors stay sharp. */
const MIN_LONG_SIDE = 1000;

/**
 * The canvas an SVG drawing or a PDF page opens on: its own size, as
 * Illustrator opens it (a small one larger, so its vectors show sharp).
 * One larger than a canvas holds yet (MAX_CANVAS a side, until the engine
 * draws in tiles) opens as large as one does, its vectors scaled to fit,
 * and `fitted` is the drawing's own size, to say so: never smaller in
 * silence.
 */
export function svgCanvas(drawing: Size): Size & { fitted: Size | null } {
  const long = Math.max(drawing.width, drawing.height);
  const fits = long <= MAX_CANVAS;
  const scale =
    long < MIN_LONG_SIDE ? MIN_LONG_SIDE / long : fits ? 1 : MAX_CANVAS / long;
  return {
    width: Math.min(MAX_CANVAS, Math.max(1, Math.round(drawing.width * scale))),
    height: Math.min(
      MAX_CANVAS,
      Math.max(1, Math.round(drawing.height * scale)),
    ),
    fitted: fits ? null : { width: drawing.width, height: drawing.height },
  };
}
