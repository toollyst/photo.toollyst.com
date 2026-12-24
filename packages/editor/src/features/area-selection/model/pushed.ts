import type { Area } from '@photo/engine';

/*
 * A selection pushed (dragged, or by the arrow keys) knows where it was
 * before the first push and how far it has come: the next push counts from
 * there, and the line round it can be the one of before, moved, until its
 * own is drawn. By the area itself, so what Undo brings back is not one.
 */

export type By = { x: number; y: number };

const pushed = new WeakMap<Area, { from: Area; by: By }>();

/** Where an area was before it was pushed, and how far it has come, in the picture's pixels. */
export const pushOf = (area: Area): { from: Area; by: By } =>
  pushed.get(area) ?? { from: area, by: { x: 0, y: 0 } };

export const notePush = (area: Area, from: Area, by: By) =>
  pushed.set(area, { from, by });

/** How far `now` is from `then` when nothing but pushes is between them; null when more is. */
export function pushBetween(then: Area, now: Area): By | null {
  const [a, b] = [pushOf(then), pushOf(now)];
  return a.from === b.from ? { x: b.by.x - a.by.x, y: b.by.y - a.by.y } : null;
}
