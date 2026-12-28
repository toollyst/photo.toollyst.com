/*
 * Places on someone (a cheek, a corner of the mouth, a waist) a hand drags
 * them by, and what their settings are for one to be under it. Pure.
 */

type Point = { x: number; y: number };

export type ShapeHandle<Key extends string = string> = {
  id: string;
  /** What of them it is of: its settings are looked at together. */
  part: string;
  /** Where it is on the picture as it was, in its pixels. */
  at: Point;
  /** The settings it drags, one or two, and the way it goes as each grows. */
  drags: readonly { key: Key; along: Point }[];
};

/** Tries for each setting: halved each time, to well under one. */
const HALVES = 11;
const MOST = 100;

/**
 * The settings of a handle's that put it at `target`, or as near as they go:
 * whole numbers. `goes` says where a place of the picture goes with some set.
 */
export function draggedTo<Key extends string>(
  { at, drags }: ShapeHandle<Key>,
  now: Readonly<Record<Key, number>>,
  goes: (set: Partial<Record<Key, number>>) => (p: Point) => Point,
  target: Point,
): Partial<Record<Key, number>> {
  const set: Partial<Record<Key, number>> = {};
  for (const { key } of drags) set[key] = now[key];
  // One goes a little with the other: twice round is as near as a pixel.
  for (let round = 0; round < drags.length; round++) {
    for (const { key, along } of drags) {
      const past = (value: number) => {
        const p = goes({ ...set, [key]: value })(at);
        return (p.x - target.x) * along.x + (p.y - target.y) * along.y > 0;
      };
      let [low, high] = [-MOST, MOST];
      if (past(low)) high = low;
      else if (!past(high)) low = high;
      for (let i = 0; i < HALVES && high > low; i++) {
        const middle = (low + high) / 2;
        if (past(middle)) high = middle;
        else low = middle;
      }
      set[key] = Math.round((low + high) / 2);
    }
  }
  return set;
}

/**
 * Which of the places are there to press, `near` apart on the screen at
 * least: the first of them first. `on` says where each is there.
 */
export function apartOnScreen<Handle>(
  handles: readonly Handle[],
  on: (handle: Handle) => Point,
  near: number,
): Handle[] {
  const taken: Point[] = [];
  return handles.filter((handle) => {
    const at = on(handle);
    if (taken.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < near)) {
      return false;
    }
    taken.push(at);
    return true;
  });
}
