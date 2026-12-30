import { type Size, type Slant, slantAcross } from '@photo/engine';
import type { SVGProps } from 'react';

import { cn } from '../lib/utils';

/** Lines on a slant over a picture `frame` pixels big, seen past it as far as the stage goes. */
export function SlantLines({
  slants,
  frame,
  className,
  ...more
}: {
  slants: readonly Slant[];
  frame: Size;
} & SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${frame.width} ${frame.height}`}
      preserveAspectRatio="none"
      {...more}
      className={cn(
        'pointer-events-none absolute inset-0 size-full overflow-visible [&_line]:[vector-effect:non-scaling-stroke]',
        className,
      )}
    >
      {slants.map((slant) => {
        const [from, to] = slantAcross(slant, frame);
        return (
          <line
            key={`${slant.x} ${slant.y} ${slant.angle}`}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
          />
        );
      })}
    </svg>
  );
}
