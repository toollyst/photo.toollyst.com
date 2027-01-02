/*
 * Photoshop's Levels: input black and white points (set by hand, or found
 * from the histogram, clipping a share of the darkest and brightest
 * pixels), midtones gamma, and output levels. Levels are 0–255 as
 * Photoshop shows them. A value past the input points is not clipped to
 * them (Photoshop's 8 and 16 bits clip it there): below the black point
 * the gamma's curve goes on mirrored, past the white point along the line
 * it is on at white, as Curves carries on its last stretch. So light past
 * white, and detail beyond the points, comes back when a later layer
 * brings it in again (RT-127); `hold` clips it as Photoshop does. Set by
 * hand, red, green and blue each go through levels of their own first.
 * Pure.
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
  /** What is past the input points is taken as them. */
  hold?: boolean;
} & Partial<
  Record<
    `${LevelsChannel}${'Black' | 'White' | 'OutputBlack' | 'OutputWhite' | 'Gamma'}`,
    number
  >
>;

/** The channels with levels of their own, before those of all. */
export const LEVELS_CHANNELS = ['red', 'green', 'blue'] as const;
type LevelsChannel = (typeof LEVELS_CHANNELS)[number];

/** Levels of one channel, or of all of them: input points, midtones and output points. */
type Points = {
  black: number;
  white: number;
  gamma: number;
  low: number;
  high: number;
};

/** The levels of channel `c` (0–2) alone; null where they change nothing, and with the automatic ones. */
export function ownLevels(settings: LevelsSettings, c: number): Points | null {
  if (settings.auto) return null;
  const channel = LEVELS_CHANNELS[c];
  const black = settings[`${channel}Black`] ?? 0;
  const white = Math.max(black + 1, settings[`${channel}White`] ?? 255);
  const gamma = settings[`${channel}Gamma`] ?? 1;
  const low = settings[`${channel}OutputBlack`] ?? 0;
  const high = settings[`${channel}OutputWhite`] ?? 255;
  const plain =
    black === 0 && white === 255 && gamma === 1 && low === 0 && high === 255;
  return plain ? null : { black, white, gamma, low, high };
}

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

function through(v: number, points: Points, hold = false): number {
  const { black, white, gamma, low, high } = points;
  const t = (v - black) / (white - black);
  const held = hold ? Math.min(1, Math.max(0, t)) : t;
  return low + (high - low) * levelCurve(held, 1 / gamma);
}

/**
 * Level `v` (0–255, or past it) through one channel's levels, unrounded
 * and unclipped: channel `c`'s (0–2) own first, then the ones of all.
 */
export function levelOf(
  v: number,
  [black, white]: LevelsBounds,
  settings: LevelsSettings,
  c?: number,
): number {
  const { gamma, outputBlack: low, outputWhite: high, hold } = settings;
  const own = c === undefined ? null : ownLevels(settings, c);
  const first = own ? through(v, own, hold) : v;
  return through(first, { black, white, gamma, low, high }, hold);
}

/** Whether levels of these bounds change nothing. */
export const isNeutralLevels = (
  bounds: readonly LevelsBounds[],
  settings: LevelsSettings,
) =>
  !settings.hold &&
  LEVELS_CHANNELS.every((_, c) => !ownLevels(settings, c)) &&
  settings.gamma === 1 &&
  settings.outputBlack === 0 &&
  settings.outputWhite === 255 &&
  bounds.every(([from, to]) => from === 0 && to === 255);
