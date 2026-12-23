/** The pop pages' slight tilts, one after another, in degrees. */
const TILT = [-2, 1.5, -1, 2, -1.5, 1];

/** The tilt of the `at`th thing in a row, `by` times as much. */
export const tiltOf = (at: number, by = 1): number =>
  (TILT[at % TILT.length] ?? 0) * by;
