import type { Size } from '@photo/engine';

/*
 * Handles of a frame on the photo, at its corners and in the middle of its
 * sides, when the frame is small: a side too short for three has none of
 * its own, and corners closer than two are pressed further out, so no two
 * places to press are over each other. A finger's are all on the screen,
 * the photo fitted to a phone: they lean in from its edge.
 */

export type Spot = { x: number; y: number };

/** The way a frame's sides go, clockwise from the top: for one with no length. */
const ROUND: readonly Spot[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

/** What is left beside a photo fitted to a phone, in px: how far past its edge a place to press goes. */
const EDGE = 16;

const between = (a: Spot, b: Spot) => Math.hypot(b.x - a.x, b.y - a.y);

/** How far places `hit` px wide all move to be within a side `length` long and its edges. */
function backIn(places: readonly number[], hit: number, length: number) {
  const over = EDGE - hit / 2;
  const low = Math.max(0, -over - Math.min(...places));
  const high = Math.max(0, Math.max(...places) - length - over);
  return low && high ? (low - high) / 2 : low - high;
}

/**
 * For a frame's corners in order (px on the screen) and handles `hit` px
 * each way: how far each corner's place to press is from the corner, and
 * the same of each side (from corner k to the next) that has one. `photo`:
 * how large it is, where a finger presses them.
 */
export function handleRoom(
  corners: readonly Spot[],
  hit: number,
  photo?: Size,
): { pushed: Spot[]; sides: (Spot | null)[] } {
  const count = corners.length;
  const next = (k: number) => (k + 1) % count;
  const lean = photo ? hit / 2 - EDGE : 0;
  const lengths = corners.map((corner, k) => between(corner, corners[next(k)]));
  /** How far in from the ends of a side its corners lean; out, where it is short. */
  const by = (k: number) => Math.min(lean, lengths[k] / 2 - hit);
  const pushed = corners.map(() => ({ x: 0, y: 0 }));
  const sides = corners.map((corner, k) => {
    const to = corners[next(k)];
    const along = lengths[k]
      ? { x: (to.x - corner.x) / lengths[k], y: (to.y - corner.y) / lengths[k] }
      : ROUND[k % 4];
    pushed[k].x += along.x * by(k);
    pushed[k].y += along.y * by(k);
    pushed[next(k)].x -= along.x * by(k);
    pushed[next(k)].y -= along.y * by(k);
    if (lengths[k] < 3 * hit) return null;
    // Square to it, with its corners.
    const inward = Math.min(by(next(k)), by((k + 3) % count));
    return { x: -along.y * inward, y: along.x * inward };
  });
  if (photo) {
    const at = (way: 'x' | 'y') =>
      corners.map((corner, k) => corner[way] + pushed[k][way]);
    const x = backIn(at('x'), hit, photo.width);
    const y = backIn(at('y'), hit, photo.height);
    for (const each of [...pushed, ...sides]) {
      if (!each) continue;
      each.x += x;
      each.y += y;
    }
  }
  return { pushed, sides };
}
