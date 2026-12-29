'use client';

import { cn } from '@photo/editor';

import { gradientCss } from '../../../shared/ui/gradient-bar';

/** A round picture of a paint, the photo's own data. */
export const Round = ({
  paint,
  ring,
  className = 'size-5',
}: {
  paint: string;
  ring?: boolean;
  className?: string;
}) => (
  <span
    aria-hidden="true"
    className={cn('shrink-0 rounded-full bg-checkerboard', className)}
  >
    <span
      className="block size-full rounded-full ring-1 ring-foreground/15 ring-inset"
      style={
        ring
          ? {
              background: paint,
              mask: 'radial-gradient(circle, transparent 5px, black 5.5px)',
            }
          : { background: paint }
      }
    />
  </span>
);

/** A layer's own fill and outline as its values, or those of a look, say them; null for none. */
export function ownPaints(values: Readonly<Record<string, unknown>>) {
  const fill = values.color ?? values.fill;
  const line =
    Number(values.strokeWidth) > 0 || values.shape === 'line'
      ? (values.stroke ?? '#000000')
      : null;
  return {
    fill:
      values.shape === 'line' || fill === undefined
        ? null
        : values.fillStyle === 'gradient' || values.fillStyle === 'radial'
          ? gradientCss([
              { at: 0, color: String(fill) },
              { at: 100, color: String(values.fillEnd ?? fill) },
            ])
          : String(fill),
    line: line === null ? null : String(line),
  };
}
