import type { Rect, Size } from '@photo/engine';

/*
 * A crop's frame under a hand: moved whole, or one of its sides or corners
 * put somewhere, on the photo and in its ratio. All in 0–1 of the photo.
 */

export type XY = { x: number; y: number };

/** A side or corner of the frame: which way it is from the middle, across and down. */
export type Handle = readonly [across: -1 | 0 | 1, down: -1 | 0 | 1];

/** Clockwise from the top left, as they are gone through. */
export const HANDLES: readonly Handle[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
];

export const isCorner = ([across, down]: Handle) => !!across && !!down;

const between = (n: number, least: number, most: number) =>
  Math.min(most, Math.max(least, n));

/** Where a handle is. */
export const placeOf = (frame: Rect, [across, down]: Handle): XY => ({
  x: frame.x + (frame.width * (across + 1)) / 2,
  y: frame.y + (frame.height * (down + 1)) / 2,
});

/** The frame moved, no further than the photo goes. */
export const movedBy = (frame: Rect, by: XY): Rect => ({
  ...frame,
  x: between(frame.x + by.x, 0, 1 - frame.width),
  y: between(frame.y + by.y, 0, 1 - frame.height),
});

/**
 * The frame with a side or corner put at a place, what is across from it
 * staying where it is. `ratio`: width over height, in 0–1 of the photo; 0,
 * any. It is never less than a pixel of the photo (`size`) each way.
 */
export function resizedTo(
  frame: Rect,
  [across, down]: Handle,
  to: XY,
  ratio: number,
  size: Size,
): Rect {
  // Where what stays is in the frame: 0, half of it or all of it.
  const [fx, fy] = [(1 - across) / 2, (1 - down) / 2];
  const at = { x: frame.x + fx * frame.width, y: frame.y + fy * frame.height };
  /** The most a side has from there on the photo. */
  const room = (from: number, share: number) =>
    Math.min(
      share > 0 ? from / share : Number.POSITIVE_INFINITY,
      share < 1 ? (1 - from) / (1 - share) : Number.POSITIVE_INFINITY,
    );
  const most = { width: room(at.x, fx), height: room(at.y, fy) };
  const least = { width: 1 / size.width, height: 1 / size.height };
  let width = across ? (to.x - at.x) * across : frame.width;
  let height = down ? (to.y - at.y) * down : frame.height;
  if (ratio > 0) {
    if (across && down) width = Math.max(width, height * ratio);
    else if (down) width = height * ratio;
    width = between(
      width,
      Math.max(least.width, least.height * ratio),
      Math.min(most.width, most.height * ratio),
    );
    height = width / ratio;
  } else {
    width = between(width, least.width, most.width);
    height = between(height, least.height, most.height);
  }
  return { x: at.x - fx * width, y: at.y - fy * height, width, height };
}

/** A frame of any shape on its side, round the same middle, as large as fits there. */
export function onItsSide(frame: Rect, size: Size): Rect {
  // As many pixels across as it had down.
  const width = (frame.height * size.height) / size.width;
  const height = (frame.width * size.width) / size.height;
  const fits = Math.min(1, 1 / width, 1 / height);
  const next = { width: width * fits, height: height * fits };
  return movedBy(
    {
      x: frame.x + (frame.width - next.width) / 2,
      y: frame.y + (frame.height - next.height) / 2,
      ...next,
    },
    { x: 0, y: 0 },
  );
}
