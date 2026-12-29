import {
  type PathData,
  type PathXY,
  type Subpath,
  segmentCount,
  segmentOf,
} from '@photo/engine';

/** A hundredth of a pixel, by arithmetic: `toFixed` of a thousand points is felt in a drag. */
const fine = (value: number) => Math.round(value * 100) / 100;
const xy = ({ x, y }: PathXY) => `${fine(x)} ${fine(y)}`;

/** A line as an SVG path, in the picture's pixels; `from`, `to`: only those of its segments. */
export function lineD(subpath: Subpath, from = 0, to = Infinity): string {
  const count = segmentCount(subpath);
  const until = Math.min(count, to);
  const start = subpath.points[from];
  if (!start || from >= until) return '';
  let d = `M${xy(start)}`;
  for (let i = from; i < until; i++) {
    const curve = segmentOf(subpath, i);
    if (curve) d += `C${xy(curve[1])} ${xy(curve[2])} ${xy(curve[3])}`;
  }
  return subpath.closed && !from && until === count ? `${d}Z` : d;
}

export const pathD = (path: PathData): string =>
  path.map((subpath) => lineD(subpath)).join('');

/** Dots at places: lines of no length, which a round or a square end draws. */
export const dotsD = (places: readonly PathXY[]): string =>
  places.map((place) => `M${xy(place)}h0`).join('');
