'use client';

import {
  CURVE_CHANNELS,
  type Curve,
  type CurveChannel,
  curveFunction,
  isLinearCurve,
  MIN_CURVE_GAP,
} from '@photo/engine';
import { NumberInput } from '@photo/ui-fields';
import { type ReactNode, useRef, useState } from 'react';

import { follow } from '../../../entities/photo';
import { msg, useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import {
  isRemovable,
  type Points,
  pointCount,
  pointOf,
  withChannel,
  withoutPoint,
  withPointAt,
  withPointMoved,
} from '../lib/curve-points';

export const CHANNEL_NAMES: Record<CurveChannel, string> = {
  rgb: 'RGB',
  red: msg('Red'),
  green: msg('Green'),
  blue: msg('Blue'),
};

const CHANNEL_STROKE: Record<CurveChannel, string> = {
  rgb: 'stroke-foreground',
  red: 'stroke-histogram-red',
  green: 'stroke-histogram-green',
  blue: 'stroke-histogram-blue',
};

/** How far past the box a dragged point goes before it is taken off. */
const REMOVE_REACH = 0.12;
/** Samples along the curve when it is drawn. */
const SAMPLES = 96;

/** A line over the box from its height (0–1) at each place across. */
const lineOf = (at: (x: number) => number) =>
  Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const x = i / SAMPLES;
    return `${i ? 'L' : 'M'}${(x * 100).toFixed(2)} ${((1 - at(x)) * 100).toFixed(2)}`;
  }).join(' ');

const level = (n: number) => Math.round(n * 255);

/**
 * The box a tone curve is drawn in: in from the left, out from the bottom,
 * in quarters. `behind`: what the tones are (a histogram).
 */
export function CurveBox({
  ref,
  id,
  label,
  behind,
  className,
  lines,
  onPointerDown,
  children,
}: {
  ref?: React.Ref<HTMLFieldSetElement>;
  id?: string;
  label: string;
  behind?: ReactNode;
  className?: string;
  /** Lines drawn over it, the last on top: how high each is at a place across. */
  lines: readonly {
    key: string;
    at: (x: number) => number;
    className: string;
    strong?: boolean;
  }[];
  onPointerDown?: (event: React.PointerEvent) => void;
  children?: ReactNode;
}) {
  return (
    <fieldset
      id={id}
      ref={ref}
      aria-label={label}
      onPointerDown={onPointerDown}
      className={cn(
        'relative aspect-square w-full min-w-0 rounded-lg border border-border bg-muted/40 select-none',
        className,
      )}
    >
      {behind}
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 size-full overflow-visible"
      >
        {[25, 50, 75].map((n) => (
          <g key={n} className="stroke-border" strokeWidth={1}>
            <line
              x1={n}
              x2={n}
              y1={0}
              y2={100}
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={0}
              x2={100}
              y1={n}
              y2={n}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
        <line
          x1={0}
          y1={100}
          x2={100}
          y2={0}
          className="stroke-muted-foreground/40"
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
        {lines.map(({ key, at, className, strong = false }) => (
          <path
            key={key}
            d={lineOf(at)}
            fill="none"
            className={className}
            strokeWidth={strong ? 2 : 1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {children}
    </fieldset>
  );
}

/**
 * One channel's tone curve, as in photo editors: drag a point to bend it,
 * press on the box to put one on the curve (or take the one there), drag
 * one off the box (or Delete) to remove it. The two ends stay. Arrow keys
 * move the focused point by one level, Shift by ten. Each drag is one undo.
 */
export function CurveGraph({
  id,
  value,
  channel,
  active,
  onActive,
  onChange,
  behind,
  free = false,
  mark = null,
  named,
  className,
}: {
  id?: string;
  value: Curve;
  channel: CurveChannel;
  /** The point its numbers are shown of. */
  active: number | null;
  onActive: (index: number | null) => void;
  onChange: (value: Curve) => void;
  behind?: ReactNode;
  /** The curve bends freely through its points (`curveFunction`). */
  free?: boolean;
  /** A tone (0–1) pointed at elsewhere: where on the curve it is. */
  mark?: number | null;
  /** What it is a curve of, said already, where that is no channel. */
  named?: string;
  className?: string;
}) {
  const t = useT();
  // A point being dragged off the box: drawn faded, removed on release.
  const [leaving, setLeaving] = useState(false);
  const area = useRef<HTMLFieldSetElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const points = value[channel];
  const count = pointCount(points);
  const curve = curveFunction(points, free);
  const name = named ?? t(CHANNEL_NAMES[channel]);

  const write = (next: Points) => onChange(withChannel(value, channel, next));
  const remove = (index: number) => {
    if (!isRemovable(points, index)) return;
    write(withoutPoint(points, index));
    onActive(null);
  };

  const placeOf = (event: { clientX: number; clientY: number }) => {
    const box = area.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return { x: 0, y: 0 };
    return {
      x: (event.clientX - box.left) / box.width,
      y: 1 - (event.clientY - box.top) / box.height,
    };
  };

  /** Drags point `index` of `from` until the pointer is let go. */
  const drag = (event: React.PointerEvent, from: Points, index: number) => {
    let off = false;
    follow(event, {
      live: true,
      of: [],
      start: () => {
        if (from !== points) write(from);
      },
      move: (moved) => {
        const { x, y } = placeOf(moved);
        const out = (n: number) => n < -REMOVE_REACH || n > 1 + REMOVE_REACH;
        off = isRemovable(from, index) && (out(x) || out(y));
        setLeaving(off);
        write(withPointMoved(from, index, { x, y }));
      },
      end: (done) => {
        setLeaving(false);
        if (done && off) write(withoutPoint(from, index));
        if (off || (!done && from !== points)) onActive(null);
      },
    });
  };

  const onAreaDown = (event: React.PointerEvent) => {
    if (event.button !== 0 || event.target !== event.currentTarget) return;
    event.preventDefault();
    const at = withPointAt(points, placeOf(event).x, free);
    onActive(at.index);
    drag(event, at.points, at.index);
    requestAnimationFrame(() =>
      buttons.current[at.index]?.focus({ preventScroll: true }),
    );
  };

  const onKeyDown = (index: number) => (event: React.KeyboardEvent) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      remove(index);
      return;
    }
    const step = (event.shiftKey ? 10 : 1) / 255;
    const dx =
      event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy =
      event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    event.stopPropagation();
    const { x, y } = pointOf(points, index);
    write(withPointMoved(points, index, { x: x + dx, y: y + dy }));
  };

  return (
    <CurveBox
      id={id}
      ref={area}
      label={t('{channel} curve', { channel: name })}
      behind={behind}
      className={cn('touch-none', className)}
      onPointerDown={onAreaDown}
      lines={[
        ...CURVE_CHANNELS.filter(
          (other) => other !== channel && !isLinearCurve(value[other]),
        ).map((other) => ({
          key: other,
          at: curveFunction(value[other], free),
          className: cn(CHANNEL_STROKE[other], 'opacity-40'),
        })),
        {
          key: channel,
          at: curve,
          className: CHANNEL_STROKE[channel],
          strong: true,
        },
      ]}
    >
      {mark === null ? null : (
        <span
          aria-hidden="true"
          data-curve-mark
          className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-brand after:absolute after:left-1/2 after:size-2 after:-translate-x-1/2 after:translate-y-1/2 after:rounded-full after:bg-brand after:content-[''] after:bottom-(--at)"
          style={
            {
              left: `${mark * 100}%`,
              '--at': `${curve(mark) * 100}%`,
            } as React.CSSProperties
          }
        />
      )}
      {Array.from({ length: count }, (_, index) => {
        const { x, y } = pointOf(points, index);
        return (
          <button
            // Points keep their order, so the place is a stable key.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={index}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            data-curve-point={index}
            aria-roledescription={t('movable point')}
            aria-label={t(
              '{channel} curve point {index} of {count}: in {in}, out {out}',
              {
                channel: name,
                index: index + 1,
                count,
                in: level(x),
                out: level(y),
              },
            )}
            onFocus={() => onActive(index)}
            onKeyDown={onKeyDown(index)}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus({ preventScroll: true });
              onActive(index);
              drag(event, points, index);
            }}
            className={cn(
              'absolute size-3.5 -translate-x-1/2 translate-y-1/2 cursor-grab rounded-full border-2 border-foreground bg-background outline-none transition-opacity after:absolute after:-inset-2 after:content-[""] focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing pointer-coarse:after:-inset-4.25',
              active === index && 'bg-foreground',
              active === index && leaving && 'opacity-30',
            )}
            style={{ left: `${x * 100}%`, bottom: `${y * 100}%` }}
          />
        );
      })}
    </CurveBox>
  );
}

/** The numbers of the curve's active point, to type; its room is kept while there is none. */
export function CurvePointFields({
  points,
  active,
  onChange,
  className,
}: {
  points: Points;
  active: number | null;
  onChange: (points: Points) => void;
  className?: string;
}) {
  const t = useT();
  const index = active !== null && active < pointCount(points) ? active : null;
  if (index === null) {
    return (
      <p
        className={cn(
          'm-0 flex h-8 items-center text-xs whitespace-nowrap text-muted-foreground pointer-coarse:h-11',
          className,
        )}
      >
        {t('No point picked')}
      </p>
    );
  }
  const { x, y } = pointOf(points, index);
  const last = pointCount(points) - 1;
  const least = index > 0 ? pointOf(points, index - 1).x + MIN_CURVE_GAP : 0;
  const most = index < last ? pointOf(points, index + 1).x - MIN_CURVE_GAP : 1;
  const field = 'grid min-w-0 flex-1 grid-cols-[auto_1fr] items-center gap-1.5';
  return (
    <div className={cn('flex gap-2', className)}>
      <span className={field}>
        <span aria-hidden="true" className="text-xs text-muted-foreground">
          {t('Input')}
        </span>
        <NumberInput
          label={t('Point input')}
          value={level(x)}
          min={Math.ceil(least * 255)}
          max={Math.floor(most * 255)}
          onChange={(to) =>
            onChange(withPointMoved(points, index, { x: to / 255, y }))
          }
          className="min-w-0 pointer-coarse:[&_input]:h-11"
        />
      </span>
      <span className={field}>
        <span aria-hidden="true" className="text-xs text-muted-foreground">
          {t('Output')}
        </span>
        <NumberInput
          label={t('Point output')}
          value={level(y)}
          min={0}
          max={255}
          onChange={(to) =>
            onChange(withPointMoved(points, index, { x, y: to / 255 }))
          }
          className="min-w-0 pointer-coarse:[&_input]:h-11"
        />
      </span>
    </div>
  );
}
