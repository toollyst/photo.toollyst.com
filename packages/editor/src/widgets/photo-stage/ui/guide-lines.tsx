'use client';

import type { DocumentLayout } from '@photo/doc';
import type { Size } from '@photo/engine';

/**
 * The document's guides and, when shown, its grid over the picture, as
 * Photoshop draws them. `frame` is the picture in pixels, as the guides
 * are. Nothing here is pressed.
 */
export function GuideLines({
  layout,
  frame,
}: {
  layout: DocumentLayout | undefined;
  frame: Size;
}) {
  const guides = layout?.guides ?? [];
  const grid = layout?.grid?.visible ? layout.grid : null;
  if (!guides.length && !grid) return null;
  const share = (value: number, of: number) => `${(value / of) * 100}%`;
  const lines = (every: number, color: string) =>
    `linear-gradient(to right, ${color} 1px, transparent 1px) 0 0 / ${share(every, frame.width)} ${share(every, frame.height)}, linear-gradient(to bottom, ${color} 1px, transparent 1px) 0 0 / ${share(every, frame.width)} ${share(every, frame.height)}`;
  return (
    <div
      aria-hidden="true"
      data-guides={guides.length}
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {grid ? (
        <span
          data-grid={grid.every}
          className="absolute inset-0 text-foreground"
          style={{
            background: [
              lines(
                grid.every,
                'color-mix(in oklab, currentColor 35%, transparent)',
              ),
              ...(grid.subdivisions > 1
                ? [
                    lines(
                      grid.every / grid.subdivisions,
                      'color-mix(in oklab, currentColor 15%, transparent)',
                    ),
                  ]
                : []),
            ].join(', '),
          }}
        />
      ) : null}
      {guides.map((guide) => (
        <span
          key={guide.id}
          className={
            guide.axis === 'x'
              ? 'absolute inset-y-0 w-px bg-brand/80'
              : 'absolute inset-x-0 h-px bg-brand/80'
          }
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
