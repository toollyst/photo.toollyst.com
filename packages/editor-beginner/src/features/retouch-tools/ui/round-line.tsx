import type { Size } from '@photo/engine';
import type { Ref } from 'react';

/** The line a hand goes round something with, over the photo. */
export function RoundLine({
  frame,
  line,
}: {
  frame: Size;
  line: Ref<SVGPathElement>;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${frame.width} ${frame.height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 size-full overflow-visible"
    >
      <path
        ref={line}
        data-patch-line
        fill="none"
        stroke="white"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        className="[filter:drop-shadow(0_0_1px_black)]"
      />
    </svg>
  );
}
