'use client';

import { gridLines, type Size } from '@photo/engine';

import { type Photo, useStageAids } from '../../../entities/photo';
import { cn } from '../../../shared/lib/utils';
import { SlantLines } from '../../../shared/ui/slant-lines';

/**
 * The document's guides and, when shown, its grid over the picture, as
 * Photoshop draws them. `frame` is the picture in pixels, as the guides
 * are; `picked` the guide in hand. Nothing here is pressed.
 */
export function GuideLines({
  photo: { layout },
  frame,
  picked,
  without,
}: {
  photo: Pick<Photo, 'layout'>;
  frame: Size;
  picked?: string | null;
  /** One that a hand has: drawn where it is instead. */
  without?: string | null;
}) {
  const shown = useStageAids((s) => s.guides);
  const guides = (shown ? (layout?.guides ?? []) : []).filter(
    ({ id }) => id !== without,
  );
  const slants = (shown ? (layout?.slants ?? []) : []).filter(
    ({ id }) => id !== without,
  );
  const grid = layout?.grid?.visible ? layout.grid : null;
  if (!guides.length && !slants.length && !grid) return null;
  const zero = layout?.zero;
  const share = (value: number, of: number) => `${(value / of) * 100}%`;
  return (
    <div
      aria-hidden="true"
      data-guides={guides.length + slants.length}
      className="pointer-events-none absolute inset-0"
    >
      {grid ? (
        <svg
          aria-hidden="true"
          data-grid={grid.every}
          viewBox={`0 0 ${frame.width} ${frame.height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full text-foreground"
        >
          {grid.subdivisions > 1 ? (
            <path
              d={gridPath(grid.every / grid.subdivisions, frame, zero)}
              className="stroke-current opacity-15 [vector-effect:non-scaling-stroke]"
            />
          ) : null}
          <path
            d={gridPath(grid.every, frame, zero)}
            className="stroke-current opacity-35 [vector-effect:non-scaling-stroke]"
          />
        </svg>
      ) : null}
      {slants.map((slant) => (
        <SlantLines
          key={slant.id}
          data-guide={slant.id}
          slants={[slant]}
          frame={frame}
          className={
            slant.id === picked
              ? '[&_line]:stroke-brand [&_line]:stroke-3'
              : '[&_line]:stroke-brand/80'
          }
        />
      ))}
      {guides.map((guide) => (
        <span
          key={guide.id}
          data-guide={guide.id}
          className={cn(
            'absolute',
            // Seen past the picture too, as far as the stage goes.
            guide.axis === 'x'
              ? '-inset-y-[100vh] w-px -translate-x-1/2'
              : '-inset-x-[100vw] h-px -translate-y-1/2',
            guide.id === picked ? 'bg-brand ring-1 ring-brand' : 'bg-brand/80',
          )}
          style={
            guide.axis === 'x'
              ? { left: share(guide.at, frame.width) }
              : { top: share(guide.at, frame.height) }
          }
        />
      ))}
    </div>
  );
}

/** A grid's lines `every` pixels, one of them each way through where the rulers count from. */
function gridPath(every: number, frame: Size, from?: { x: number; y: number }) {
  const { x, y } = gridLines({ every, subdivisions: 1, from }, frame);
  return [
    ...x.map((at) => `M${at} 0V${frame.height}`),
    ...y.map((at) => `M0 ${at}H${frame.width}`),
  ].join('');
}
