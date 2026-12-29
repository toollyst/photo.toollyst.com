import { create } from 'zustand';

type PathOptions = {
  /** As ⇧ held: level, upright or at 45° from the last point. */
  eighths: boolean;
  /** As ⌥ held: a handle moves alone, the other side stays. */
  alone: boolean;
  /** As ⇧ held on a point: it is picked besides the others. */
  several: boolean;
};

/** The keys of a hand that has none, a finger: on until pressed again, for this visit. */
export const usePathOptions = create<PathOptions>(() => ({
  eighths: false,
  alone: false,
  several: false,
}));

export const setPathOptions = (change: Partial<PathOptions>) =>
  usePathOptions.setState(change);
