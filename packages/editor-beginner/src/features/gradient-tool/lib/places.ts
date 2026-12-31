import type { XY } from '../../../shared/lib/stage/drag-on-stage';

export const between = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);

/** Which of the places is nearest to a press, within reach; the later of two alike, as it is drawn over the other; -1 for none. */
export function nearest(places: readonly XY[], at: XY, reach: number): number {
  let best = -1;
  let least = reach;
  places.forEach((place, index) => {
    const away = between(place, at);
    if (away > least) return;
    least = away;
    best = index;
  });
  return best;
}

/** How far along the line from `a` to `b` the place nearest `at` is (0–1 on it), and how far off it `at` is. */
export function alongLine(a: XY, b: XY, at: XY) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  const share = long ? ((at.x - a.x) * dx + (at.y - a.y) * dy) / long : 0;
  const on = Math.min(1, Math.max(0, share));
  return {
    share: on,
    away: between(at, { x: a.x + dx * on, y: a.y + dy * on }),
  };
}

export const lerp = (a: XY, b: XY, by: number): XY => ({
  x: a.x + (b.x - a.x) * by,
  y: a.y + (b.y - a.y) * by,
});

/** `at` turned about `from` to the nearest eighth of a turn, as far off as it is. */
export function inEighths(from: XY, at: XY): XY {
  const step = Math.PI / 4;
  const angle =
    Math.round(Math.atan2(at.y - from.y, at.x - from.x) / step) * step;
  const long = between(from, at);
  return {
    x: from.x + Math.cos(angle) * long,
    y: from.y + Math.sin(angle) * long,
  };
}
