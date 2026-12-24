import type { AreaChange } from '@photo/doc';
import { type Size, thinLine } from '@photo/engine';

import type { XY } from './box';

/*
 * An outline drawn bit by bit: a point put, a stretch drawn by hand, or a
 * way found along an edge, each one piece to take back. Points are 0–1 of
 * the picture, and may lie past it. Pure.
 */

export type Piece = {
  /** Where it goes from the end of the piece before. */
  points: readonly XY[];
  /** On the first alone: how the outline changes the selection, once closed. */
  change?: AreaChange;
};

/** A line drawn by hand is thinned to within this many pixels of the picture. */
export const THIN = 0.5;

/** All of the pieces as one line. */
export const lineOf = (pieces: readonly Piece[]): XY[] =>
  pieces.flatMap(({ points }) => points);

/** A stretch drawn by hand without the points that hardly bend it. */
export function thinned(points: readonly XY[], { width, height }: Size): XY[] {
  const pixels = points.map(({ x, y }) => ({ x: x * width, y: y * height }));
  return thinLine(pixels, THIN).map(({ x, y }) => ({
    x: x / width,
    y: y / height,
  }));
}

/**
 * Whether the line, closed, goes round anything: three corners at the
 * least once what hardly bends it is left out, not all on one line. How
 * many pieces it took says nothing: one stretch may go all the way round.
 */
export function goesRound(points: readonly XY[], size: Size): boolean {
  const [first] = points;
  if (!first || points.length < 3) return false;
  const { width, height } = size;
  const pixels = [...points, first].map(({ x, y }) => ({
    x: x * width,
    y: y * height,
  }));
  // The farthest from the first, then the farthest from the line between.
  const [from] = pixels;
  let far = from;
  let most = 0;
  for (const point of pixels) {
    const away = Math.hypot(point.x - from.x, point.y - from.y);
    if (away > most) [far, most] = [point, away];
  }
  if (most <= THIN) return false;
  const [dx, dy] = [(far.x - from.x) / most, (far.y - from.y) / most];
  return pixels.some(
    ({ x, y }) => Math.abs((x - from.x) * dy - (y - from.y) * dx) > THIN,
  );
}

/** `to` turned about `from` onto the nearest of eight ways, in the picture's pixels. */
export function toEighth(from: XY, to: XY, { width, height }: Size): XY {
  const dx = (to.x - from.x) * width;
  const dy = (to.y - from.y) * height;
  const length = Math.hypot(dx, dy);
  if (!length) return to;
  const turn = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / turn) * turn;
  // As far along that way as the hand is.
  const along = dx * Math.cos(angle) + dy * Math.sin(angle);
  return {
    x: from.x + (Math.cos(angle) * along) / width,
    y: from.y + (Math.sin(angle) * along) / height,
  };
}
