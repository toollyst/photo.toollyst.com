/*
 * Photoshop's Levels: input black and white points (set by hand, or found
 * from the histogram, clipping a share of the darkest and brightest
 * pixels), midtones gamma, and output levels. Levels are 0–255 as
 * Photoshop shows them. A value past the input points is not clipped to
 * them (Photoshop's 8 and 16 bits clip it there): below the black point
 * the gamma's curve goes on mirrored, past the white point along the line
 * it is on at white, as Curves carries on its last stretch. So light past
 * white, and detail beyond the points, comes back when a later layer
 * brings it in again (RT-127). Pure.
 */

export type LevelsSettings = {
  auto: boolean;
  perChannel: boolean;
  /** Percent of pixels allowed past each end when automatic. */
  clip: number;
  black: number;
  white: number;
  gamma: number;
  outputBlack: number;
  outputWhite: number;
};

/** Input black and white of one channel, 0–255. */
export type LevelsBounds = [number, number];

/** The luma level (Rec. 709, rounded down) the automatic shared levels count, of 8-bit channels. */
export const lumaLevel = (r: number, g: number, b: number) =>
  // In whole numbers, so a gray never falls a level short of itself.
  Math.floor((2126 * r + 7152 * g + 722 * b) / 10000);

/** The levels below which and above which `clip` percent of the pixels fall. */
export function clipRange(
  histogram: ArrayLike<number>,
  total: number,
  clip: number,
): LevelsBounds {
  const limit = (total * clip) / 100;
  let low = 0;
  for (let seen = 0; low < 255; low++) {
    seen += histogram[low];
    if (seen > limit) break;
  }
  let high = 255;
  for (let seen = 0; high > 0; high--) {
    seen += histogram[high];
    if (seen > limit) break;
  }
  return high > low ? [low, high] : [0, 255];
}

/**
 * Each channel's input black and white. Automatic levels read
 * `histograms` (red, green, blue and luma levels, `lumaLevel`, of all
 * `total` pixels).
 */
export function levelsBounds(
  settings: LevelsSettings,
  histograms: readonly ArrayLike<number>[] | null,
  total: number,
): LevelsBounds[] {
  if (!settings.auto || !histograms) {
    const manual: LevelsBounds = [
      settings.black,
      Math.max(settings.black + 1, settings.white),
    ];
    return [manual, manual, manual];
  }
  if (settings.perChannel) {
    return [0, 1, 2].map((c) => clipRange(histograms[c], total, settings.clip));
  }
  const shared = clipRange(histograms[3], total, settings.clip);
  return [shared, shared, shared];
}

/**
 * The midtones' curve on `t`, 0 at the input black and 1 at its white:
 * `t` to the `power` (1 / gamma), odd round black, and past white the
 * line it is on there (slope `power`), never the power's steep or
 * explosive growth.
 */
export function levelCurve(t: number, power: number): number {
  if (t > 1) return 1 + power * (t - 1);
  return Math.sign(t) * Math.abs(t) ** power;
}

/** Level `v` (0–255, or past it) through one channel's levels, unrounded and unclipped. */
export function levelOf(
  v: number,
  [from, to]: LevelsBounds,
  settings: LevelsSettings,
): number {
  const low = settings.outputBlack;
  const high = settings.outputWhite;
  const t = (v - from) / (to - from);
  return low + (high - low) * levelCurve(t, 1 / settings.gamma);
}

/** Whether levels of these bounds change nothing. */
export const isNeutralLevels = (
  bounds: readonly LevelsBounds[],
  settings: LevelsSettings,
) =>
  settings.gamma === 1 &&
  settings.outputBlack === 0 &&
  settings.outputWhite === 255 &&
  bounds.every(([from, to]) => from === 0 && to === 255);
