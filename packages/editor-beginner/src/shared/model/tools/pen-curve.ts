import { settings } from '@photo/editor/platform';
import { curveFunction, LINEAR_POINTS } from '@photo/engine';
import { create } from 'zustand';

/*
 * How a hand's pressing is felt: a curve from what a pen says (0–1) to what
 * every brush takes. A light hand has it rise soon, a heavy one late. The
 * person's, so it stays on this device.
 */

const KEY = 'toollyst:pen-curve';

function kept(): readonly number[] {
  try {
    const read = JSON.parse(settings().get(KEY) ?? 'null') as unknown;
    const whole =
      Array.isArray(read) &&
      read.length >= 4 &&
      read.length % 2 === 0 &&
      read.every((n) => typeof n === 'number' && n >= 0 && n <= 1);
    return whole ? (read as number[]) : LINEAR_POINTS;
  } catch {
    return LINEAR_POINTS;
  }
}

/** Its points (x, y pairs); null until it is read. */
export const usePenCurve = create<{ points: readonly number[] | null }>(() => ({
  points: null,
}));

/** The same outside of a screen being drawn. */
export function penCurve(): readonly number[] {
  const { points } = usePenCurve.getState();
  if (points) return points;
  const read = kept();
  usePenCurve.setState({ points: read });
  return read;
}

export function setPenCurve(points: readonly number[]) {
  usePenCurve.setState({ points });
  try {
    settings().set(KEY, JSON.stringify(points));
  } catch {
    // Blocked: it stays for this visit.
  }
}

let of: readonly number[] | null = null;
let felt = (pressure: number) => pressure;

/** What a brush takes of how hard a pen is pressed. */
export function feltAs(pressure: number): number {
  const points = penCurve();
  if (points !== of) {
    of = points;
    felt = curveFunction(points);
  }
  return Math.min(1, Math.max(0, felt(pressure)));
}
