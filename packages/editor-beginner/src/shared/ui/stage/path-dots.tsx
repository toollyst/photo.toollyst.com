'use client';

import type { PathXY } from '@photo/engine';

import { dotsD } from '../../lib/path-svg';

/** As thick at any zoom, nothing in it. */
export const FIXED = 'fill-none [vector-effect:non-scaling-stroke]';

/** A line with its color, over any picture. */
export const Line = ({ d, faint = false }: { d: string; faint?: boolean }) => (
  <g className={faint ? 'opacity-60' : undefined}>
    <path d={d} className={`${FIXED} stroke-white stroke-3`} />
    <path d={d} className={`${FIXED} stroke-brand stroke-[1.5px]`} />
  </g>
);

const CAPS = {
  square: '[stroke-linecap:square]',
  round: '[stroke-linecap:round]',
};

/**
 * Dots as large at any zoom, however many in two paths: a square or round
 * end of lines with no length. `full`: filled with the color.
 */
export function Dots({
  places,
  shape,
  full = false,
  small = false,
}: {
  places: readonly PathXY[];
  shape: keyof typeof CAPS;
  full?: boolean;
  small?: boolean;
}) {
  if (!places.length) return null;
  const d = dotsD(places);
  const cap = `${FIXED} ${CAPS[shape]}`;
  return (
    <>
      <path
        d={d}
        className={`${cap} ${full ? 'stroke-white' : 'stroke-brand'} ${small ? 'stroke-9 pointer-coarse:stroke-13' : 'stroke-10 pointer-coarse:stroke-15'}`}
      />
      <path
        d={d}
        className={`${cap} ${full ? 'stroke-brand' : 'stroke-white'} ${small ? 'stroke-6 pointer-coarse:stroke-9' : 'stroke-7 pointer-coarse:stroke-11'}`}
      />
    </>
  );
}
