import type { DepthFocus, DepthSpan } from '@photo/engine';

/*
 * What is in focus as the two ends of a bar whose own ends are the nearest
 * and the farthest that show (0–100): a photo cropped to depths 80–100 has
 * all of the bar for them. The layer keeps a middle and a reach either side
 * of it, on the whole photo's scale.
 */

export type End = 'low' | 'high';
export type Ends = Record<End, number>;

const within = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));
const hundredths = (value: number) => Math.round(value * 100) / 100;

/** Where what is in focus stands on the bar; past its ends, at them. */
export function endsOf(
  { focus, range }: DepthFocus,
  { near, far }: DepthSpan,
): Ends {
  const at = (depth: number) =>
    Math.round(within((depth - near) / (far - near), 0, 1) * 100);
  return { low: at(focus - range), high: at(focus + range) };
}

/** One end moved to a place of the bar, the other where it is. */
export function withEnd(
  now: DepthFocus,
  span: DepthSpan,
  end: End,
  to: number,
): DepthFocus {
  const depth = span.near + (within(to, 0, 100) / 100) * (span.far - span.near);
  const low = Math.max(0, now.focus - now.range);
  const high = Math.min(100, now.focus + now.range);
  const from = end === 'low' ? Math.min(depth, high) : low;
  const until = end === 'low' ? high : Math.max(depth, low);
  return {
    ...now,
    focus: hundredths((from + until) / 2),
    range: hundredths((until - from) / 2),
  };
}

/** All of it moved by so much of the bar (0–100), as deep as it is; its middle stays on the bar. */
export const movedBy = (
  now: DepthFocus,
  { near, far }: DepthSpan,
  by: number,
): DepthFocus => ({
  ...now,
  focus: hundredths(within(now.focus + (by / 100) * (far - near), near, far)),
});
