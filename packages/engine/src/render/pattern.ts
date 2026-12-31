// Worker only. A pattern as a canvas paint: its tile (a built-in one, or
// a picture) repeated from an origin, turned and scaled. The pattern fill
// layer and the pattern overlay style both paint with it.

import { type PatternName, patternTile } from '../core/paint/pattern';
import { createCanvas } from './canvas';

export type PatternPaint = {
  /** How wide one repeat is, in pixels of what is painted (height keeps the tile's shape). */
  side: number;
  /** Degrees, clockwise. */
  angle: number;
  /** Where a repeat starts, in pixels of what is painted. */
  origin: { x: number; y: number };
};

/** A built-in pattern's tile, drawn at the size it is painted. */
export function builtInTile(
  name: PatternName,
  side: number,
  color: string,
  background: string,
): OffscreenCanvas {
  const tile = patternTile(name, side, color, background);
  const [canvas, context] = createCanvas(tile.width, tile.height);
  context.putImageData(
    new ImageData(new Uint8ClampedArray(tile.data), tile.width, tile.height),
    0,
    0,
  );
  return canvas;
}

/**
 * A paint that repeats `tile` (`side` pixels a repeat however big the tile
 * is), turned about the origin. Null where the canvas can't make one.
 */
export function patternPaint(
  context: OffscreenCanvasRenderingContext2D,
  tile: CanvasImageSource & { width: number; height: number },
  { side, angle, origin }: PatternPaint,
): CanvasPattern | null {
  const paint = context.createPattern(tile, 'repeat');
  if (!paint) return null;
  paint.setTransform(
    new DOMMatrix()
      .translate(origin.x, origin.y)
      .rotate(angle)
      .scale(side / tile.width),
  );
  return paint;
}
