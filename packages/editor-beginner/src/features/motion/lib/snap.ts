/** Nearer than this, in px, what is dragged goes to the time beside it. */
const REACH = 6;

/** The time nearest `t` of those things can be put at, within reach; else its frame. */
export function snapped(
  t: number,
  times: readonly number[],
  scale: number,
  fps: number,
): number {
  let best = Math.round(t * fps) / fps;
  let least = REACH / scale;
  for (const each of times) {
    const away = Math.abs(each - t);
    if (away < least) {
      least = away;
      best = each;
    }
  }
  return best;
}

/** How far to move something whose ends are at `ends`, so one of them is where a time is. */
export function snappedBy(
  by: number,
  ends: readonly number[],
  times: readonly number[],
  scale: number,
  fps: number,
): number {
  let best = Math.round(by * fps) / fps;
  let least = REACH / scale;
  for (const end of ends) {
    for (const each of times) {
      const away = Math.abs(end + by - each);
      if (away < least) {
        least = away;
        best = each - end;
      }
    }
  }
  return best;
}

/** "0:02.4", to a tenth of a second. */
export function clock(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
}

const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

/** How far apart the ruler's marks are, in seconds, so their words stand clear of each other. */
export const markStep = (scale: number) =>
  STEPS.find((step) => step * scale >= 56) ?? 600;

/** Pixels a second it is looked at by at the nearest: a frame wide enough to put a finger on. */
const NEAREST = 400;

/** How many times nearer than all of it a timeline can be looked at. */
export const mostTimes = (fit: number) => Math.max(20, NEAREST / fit);
