'use client';

import type { Size } from '@photo/engine';
import type { ReactNode, Ref } from 'react';

/*
 * A line as a hand draws it on the photo, before it is what is selected:
 * white with black dashes, so it shows on any picture, as thick and as long
 * at any zoom. Its points are pixels of the picture.
 */

const LINE = 'fill-none stroke-2 [vector-effect:non-scaling-stroke]';
export const LINE_UNDER = `${LINE} stroke-white`;
export const LINE_OVER = `${LINE} stroke-black [stroke-dasharray:6_6]`;

/** The picture's own box to draw in: where its pixels are, past its edges too. */
export function OnPicture({
  frame,
  ref,
  children,
}: {
  frame: Size;
  ref?: Ref<SVGSVGElement>;
  children?: ReactNode;
}) {
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      viewBox={`0 0 ${frame.width || 1} ${frame.height || 1}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 size-full overflow-visible"
    >
      {children}
    </svg>
  );
}

/** One line of it, by its path. */
export const DrawnLine = ({ d }: { d: string }) => (
  <>
    <path d={d} className={LINE_UNDER} />
    <path d={d} className={LINE_OVER} />
  </>
);

/** What a hand is on, or what would come of it: lit, its edge seen on any picture; `goes`: it would go. */
export const LitPart = ({ d, goes = false }: { d: string; goes?: boolean }) => (
  <>
    <path
      d={d}
      fillRule="evenodd"
      className={goes ? 'fill-destructive/50' : 'fill-white/35'}
    />
    <DrawnLine d={d} />
  </>
);

/** A line something would go on, lit: nothing in it is meant. */
export const LitLine = ({ d }: { d: string }) => (
  <>
    <path d={d} className={LINE_UNDER.replace('stroke-2', 'stroke-4')} />
    <path data-lit-line d={d} className={`${LINE} stroke-brand`} />
  </>
);
