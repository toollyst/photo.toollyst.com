'use client';

import {
  isSmooth,
  type PathData,
  type PathPlaceAt,
  type PathXY,
  type Size,
} from '@photo/engine';

import { OnPicture } from '../../../shared/ui/drawn-line';
import { type Handle, placeKey, pointIn } from '../lib/hit';
import { dotsD, pathD } from '../lib/svg';

const FIXED = 'fill-none [vector-effect:non-scaling-stroke]';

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

/**
 * A path's line, its points (square where it breaks, round where it
 * doesn't, filled when picked) and the handles that show. However many
 * points there are, it is a few elements.
 */
export function PathMarks({
  path,
  d = pathD(path),
  frame,
  picked,
  handles,
}: {
  path: PathData;
  /** The line itself, when not all of it is there yet. */
  d?: string;
  frame: Size;
  picked: readonly PathPlaceAt[];
  handles: readonly Handle[];
}) {
  const chosen = new Set(picked.map(placeKey));
  const groups: Record<string, PathXY[]> = {
    square: [],
    round: [],
    squarePicked: [],
    roundPicked: [],
  };
  path.forEach(({ points }, subpath) => {
    points.forEach((each, point) => {
      const shape = isSmooth(each) ? 'round' : 'square';
      const is = chosen.has(placeKey({ subpath, point }));
      groups[is ? `${shape}Picked` : shape].push(each);
    });
  });
  const ends = handles.flatMap(({ place, part }) => {
    const from = pointIn(path, place);
    const to = from?.[part];
    return from && to ? [{ from, to }] : [];
  });
  return (
    <OnPicture frame={frame}>
      <Line d={d} />
      <path
        d={ends
          .map(({ from, to }) => `M${from.x} ${from.y}L${to.x} ${to.y}`)
          .join('')}
        className={`${FIXED} stroke-brand`}
      />
      <Dots places={groups.square} shape="square" />
      <Dots places={groups.round} shape="round" />
      <Dots places={groups.squarePicked} shape="square" full />
      <Dots places={groups.roundPicked} shape="round" full />
      <Dots places={ends.map(({ to }) => to)} shape="round" small />
    </OnPicture>
  );
}
