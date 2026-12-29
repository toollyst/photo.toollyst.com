import { create } from 'zustand';

type PathOptions = {
  /** What a line drawn becomes: a line in the color, or, closed, a shape filled with it. */
  look: 'line' | 'fill';
  /** How thick a line is, % of the photo's shorter side. */
  width: number;
  /** As ⇧ held: level, upright or at 45° from the last point. */
  eighths: boolean;
  /** As ⌥ held: a handle moves alone, the other side stays. */
  alone: boolean;
  /** As ⇧ held on a point: it is picked besides the others. */
  several: boolean;
};

/**
 * How paths are drawn and their points edited, for this visit. The last
 * three are the keys of a hand that has none: a finger.
 */
export const usePathOptions = create<PathOptions>(() => ({
  look: 'line',
  width: 0.6,
  eighths: false,
  alone: false,
  several: false,
}));

export const setPathOptions = (change: Partial<PathOptions>) =>
  usePathOptions.setState(change);

/** The width a line can have. */
export const LINE_WIDTH = { min: 0.05, max: 10, step: 0.05 };
