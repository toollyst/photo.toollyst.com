import { dotsD } from '../../../shared/lib/path-svg';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { FIXED } from '../../../shared/ui/stage/path-dots';

const ROUND = `${FIXED} [stroke-linecap:round]`;

/** Colors where they are on the photo, each a dot of its own color, as large at any zoom; the picked one ringed. */
export const ColorDots = ({
  dots,
}: {
  dots: readonly { at: XY; color: string; picked: boolean }[];
}) =>
  dots.map(({ at, color, picked }, index) => {
    const d = dotsD([at]);
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: they have no more than their place in the list
      <g key={index} data-dot={picked ? 'picked' : ''}>
        <path
          d={d}
          className={`${ROUND} ${picked ? 'stroke-brand stroke-20 pointer-coarse:stroke-28' : 'stroke-black/50 stroke-17 pointer-coarse:stroke-25'}`}
        />
        <path
          d={d}
          className={`${ROUND} stroke-15 stroke-white pointer-coarse:stroke-23`}
        />
        <path
          d={d}
          className={`${ROUND} stroke-11 pointer-coarse:stroke-19`}
          // The photo's own data; clear shows the white under it.
          style={{ stroke: color }}
        />
      </g>
    );
  });
