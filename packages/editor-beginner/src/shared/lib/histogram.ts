import type { LevelCounts } from '@photo/engine';

/*
 * A histogram's shape from a picture's counted levels, for every place one
 * is drawn: over the photo's values, behind levels and curves. Pure.
 */

export type Channel = 'red' | 'green' | 'blue';
export const CHANNELS: readonly Channel[] = ['red', 'green', 'blue'];

/** The drawing's height, finer than any screen's; its width is the 256 levels. */
export const TALL = 1000;

/**
 * The most of a picture's pixels one level can stand for before it is cut
 * off at the top: 4 levels' even share. A background of one color, or a
 * black border, would press everything else flat.
 */
const MOST = 4 / 256;

/** How many pixels reach the top: the tallest level but black and white, whose piles say only what is lost. */
export function heightFor(
  channels: readonly ArrayLike<number>[],
  shown: number,
): number {
  let tallest = 0;
  for (const bins of channels) {
    for (let v = 1; v < 255; v++) tallest = Math.max(tallest, bins[v]);
  }
  const most = Math.max(1, shown * MOST);
  return tallest ? Math.min(tallest, most) : most;
}

/** One channel's shape as a path, a level across and `TALL` high; nothing where a level has no pixels. */
export function areaPath(bins: ArrayLike<number>, height: number): string {
  let path = '';
  let open = false;
  for (let v = 0; v < bins.length; v++) {
    const count = bins[v];
    if (count > 0) {
      const top = Math.round(TALL * (1 - Math.min(1, count / height)));
      path += `${open ? '' : `M${v} ${TALL}`}V${top}H${v + 1}`;
    } else if (open) {
      path += `V${TALL}Z`;
    }
    open = count > 0;
  }
  return open ? `${path}V${TALL}Z` : path;
}

/** The lower of channels at every level: where they lie over one another. */
export function lowest([
  first,
  ...others
]: readonly ArrayLike<number>[]): number[] {
  const least = Array.from(first);
  for (const bins of others) {
    for (let v = 0; v < least.length; v++) {
      if (bins[v] < least[v]) least[v] = bins[v];
    }
  }
  return least;
}

/**
 * A channel's levels where a table (0–255 to 0–255) puts them: what is
 * seen by whatever comes after it. Neighbors it spreads apart stay joined.
 */
export function movedBy(
  bins: ArrayLike<number>,
  table: ArrayLike<number>,
): number[] {
  const moved = new Array<number>(256).fill(0);
  for (let v = 0; v < 256; v++) moved[table[v]] += bins[v];
  for (let v = 0; v < 255; v++) {
    const [from, to] = [table[v], table[v + 1]];
    if (to - from < 2 || !bins[v] || !bins[v + 1]) continue;
    for (let at = from + 1; at < to; at++) {
      const along = (at - from) / (to - from);
      moved[at] = bins[v] + (bins[v + 1] - bins[v]) * along;
    }
  }
  return moved;
}

/** The channels with pixels at an end: black, or white. */
export const lostIn = (
  counts: Pick<LevelCounts, Channel>,
  end: 'shadows' | 'highlights',
): Channel[] =>
  CHANNELS.filter((channel) => counts[channel][end === 'shadows' ? 0 : 255]);

const filled = (bins: Uint32Array) =>
  bins.reduce((sum, count) => sum + (count ? 1 : 0), 0);

/** Whether a picture is one color all over, or clear: no photo. */
export const isOneColor = (counts: LevelCounts): boolean =>
  !counts.shown || CHANNELS.every((channel) => filled(counts[channel]) === 1);

/**
 * Whether there is nothing to draw: nothing shows, or (`blank`: on a
 * canvas with no photo under its layers) all of it is still black or white.
 */
export const isEmpty = (counts: LevelCounts, blank: boolean): boolean =>
  !counts.shown ||
  (blank &&
    CHANNELS.every(
      (channel) => !counts[channel].subarray(1, 255).some(Boolean),
    ));
