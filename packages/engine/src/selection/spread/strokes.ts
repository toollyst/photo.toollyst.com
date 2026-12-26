import type { QuickStroke } from '../quick';

/*
 * Where a round brush went, on a grid: which of its cells it covered. Pure.
 */

/** A brush stroke that selects, or takes away. */
export type SpreadStroke = QuickStroke & { erase?: boolean };

/**
 * The middle of a brush, of its width, says what is the thing, and is taken
 * whatever is under it: a hand strays over the edge with its rim.
 */
export const CORE = 0.5;

/** Whole cells of a grid, `right` and `bottom` not in it. */
export type Span = { left: number; top: number; right: number; bottom: number };

/** How wide a stroke's brush is, in pixels of a picture. */
export const brushOf = (
  { size }: QuickStroke,
  { width, height }: { width: number; height: number },
) => Math.max(1, (Math.min(width, height) * size) / 100);

/** The box round where a stroke went, in pixels of the picture; null for one that went nowhere. */
export function strokeSpan(
  stroke: QuickStroke,
  size: { width: number; height: number },
): Span | null {
  const { points } = stroke;
  if (points.length < 2) return null;
  const reach = brushOf(stroke, size) / 2;
  const box = {
    left: Number.POSITIVE_INFINITY,
    top: Number.POSITIVE_INFINITY,
    right: Number.NEGATIVE_INFINITY,
    bottom: Number.NEGATIVE_INFINITY,
  };
  for (let i = 0; i + 1 < points.length; i += 2) {
    const [x, y] = [points[i] * size.width, points[i + 1] * size.height];
    box.left = Math.min(box.left, x - reach);
    box.right = Math.max(box.right, x + reach);
    box.top = Math.min(box.top, y - reach);
    box.bottom = Math.max(box.bottom, y + reach);
  }
  return box;
}

/**
 * Marks with `value` the cells of a grid whose middles a stroke went over.
 * The grid is `into`, over `span` of cells `pixel` of the picture's pixels
 * wide; `part` of the brush's width counts (1, all of it).
 */
export function markStroke(
  stroke: QuickStroke,
  size: { width: number; height: number },
  pixel: number,
  span: Span,
  into: Uint8Array | Uint8ClampedArray,
  { part = 1, value = 1 } = {},
) {
  const { points } = stroke;
  const wide = span.right - span.left;
  const radius = Math.max(0.5, (brushOf(stroke, size) * part) / 2 / pixel);
  const step = Math.max(0.5, radius / 4);
  const disc = (x: number, y: number) => {
    const from = Math.max(span.top, Math.ceil(y - radius - 0.5));
    const to = Math.min(span.bottom - 1, Math.floor(y + radius - 0.5));
    for (let row = from; row <= to; row++) {
      const half = Math.sqrt(Math.max(0, radius ** 2 - (row + 0.5 - y) ** 2));
      const left = Math.max(span.left, Math.ceil(x - half - 0.5));
      const right = Math.min(span.right - 1, Math.floor(x + half - 0.5));
      if (right < left) continue;
      const at = (row - span.top) * wide - span.left;
      into.fill(value, at + left, at + right + 1);
    }
    // However thin, it is on the cell it is in.
    const [u, v] = [Math.floor(x), Math.floor(y)];
    if (u < span.left || u >= span.right || v < span.top || v >= span.bottom) {
      return;
    }
    into[(v - span.top) * wide + u - span.left] = value;
  };
  let [lastX, lastY] = [0, 0];
  for (let i = 0; i + 1 < points.length; i += 2) {
    const x = (points[i] * size.width) / pixel;
    const y = (points[i + 1] * size.height) / pixel;
    if (i) {
      const steps = Math.ceil(Math.hypot(x - lastX, y - lastY) / step);
      for (let s = 1; s < steps; s++) {
        disc(
          lastX + ((x - lastX) * s) / steps,
          lastY + ((y - lastY) * s) / steps,
        );
      }
    }
    disc(x, y);
    [lastX, lastY] = [x, y];
  }
}
