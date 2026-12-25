import { cn } from '../../../shared/lib/utils';

/*
 * What handles are drawn with over any photo: light within dark, and dimmed
 * while another of them is dragged, so the result is seen past it.
 */

/** Dims what isn't in hand while something is. */
export const aside = (held: string | null, ...own: string[]) =>
  cn(
    'transition-opacity duration-150 motion-reduce:transition-none',
    held !== null && !own.includes(held) && 'opacity-25',
  );

/** The look of a round grip: light within dark, on any photo. */
export const GRIP =
  'block rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgb(0_0_0/0.55),0_1px_4px_rgb(0_0_0/0.4)] ring-white ring-offset-2 ring-offset-black/60 group-focus-visible:ring-2';

/** A line drawn twice, light over dark, in CSS pixels of the picture's box; with `onPress`, taken anywhere along it. */
export function LightLine({
  d,
  dashed = false,
  className,
  onPress,
}: {
  d: string;
  dashed?: boolean;
  className?: string;
  onPress?: (event: React.PointerEvent<SVGPathElement>) => void;
}) {
  const line = {
    d,
    fill: 'none',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    ...(dashed ? { strokeDasharray: '6 5' } : {}),
  } as const;
  return (
    <g className={className}>
      <path {...line} strokeWidth={4} className="stroke-black/45" />
      <path {...line} strokeWidth={1.5} className="stroke-white" />
      {onPress ? (
        <path
          d={d}
          fill="none"
          stroke="transparent"
          onPointerDown={onPress}
          className="cursor-grab touch-none stroke-[16px] [pointer-events:stroke] active:cursor-grabbing pointer-coarse:stroke-[32px]"
        />
      ) : null}
    </g>
  );
}
