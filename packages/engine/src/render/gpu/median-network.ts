/*
 * The median of a small window by comparisons alone: no branch and no
 * array, so a shader takes three channels at once. Values are kept in as
 * few places as can still hold the median; each round finds the least and
 * the greatest of them, neither of which can be it, drops both and takes
 * the next value in. Pure.
 */

export type NetworkStep =
  /** Value `load` of the window into `place`. */
  | { load: number; place: number }
  /** The lesser of the two places into `low`, the greater into `high`. */
  | { low: number; high: number };

/** The steps that leave the median of `count` values (odd, 3 or more) in place 1. */
export function medianNetwork(count: number): NetworkStep[] {
  const places = (count + 1) / 2 + 1;
  const steps: NetworkStep[] = [];
  for (let i = 0; i < places; i++) steps.push({ load: i, place: i });
  for (let held = places, next = places; ; held--) {
    // In pairs, then the least of the lesser ones into the first place and
    // the greatest of the greater into the last.
    const half = held >> 1;
    for (let i = 0; i < half; i++) steps.push({ low: i, high: held - 1 - i });
    for (let i = 1; i < held - half; i++) steps.push({ low: 0, high: i });
    for (let i = half; i < held - 1; i++) {
      steps.push({ low: i, high: held - 1 });
    }
    if (held === 3) return steps;
    steps.push({ load: next++, place: 0 });
  }
}
