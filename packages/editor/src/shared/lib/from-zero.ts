import type { CSSProperties } from 'react';

/** How wide a slider's thumb is (`w-6`): its middle goes no nearer the ends than half of it. */
const THUMB = '1.5rem';

/** Where a place along a slider (0–1) is on its track. */
const placeOn = (at: number) =>
  `calc(${THUMB} / 2 + (100% - ${THUMB}) * ${Math.round(at * 1e4) / 1e4})`;

/**
 * What fills a slider that goes both ways from 0 there: from 0 to where it
 * is, so one nobody touched has nothing filled (`fill-from-zero` in
 * `editor.css`). Nothing for one that starts at its end.
 */
export function fromZero(
  value: number,
  min: number,
  max: number,
): { className?: string; style?: CSSProperties } {
  if (!(min < 0 && max > 0)) return {};
  const at = (n: number) =>
    (Math.min(max, Math.max(min, n)) - min) / (max - min);
  const [from, to] = [at(0), at(value)].sort((a, b) => a - b);
  return {
    className: 'fill-from-zero',
    style: {
      '--fill-from': placeOn(from),
      '--fill-to': placeOn(to),
    } as CSSProperties,
  };
}
