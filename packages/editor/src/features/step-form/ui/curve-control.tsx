'use client';

import {
  CURVE_CHANNELS,
  type Curve,
  type CurveChannel,
  type CurveProp,
  clamp,
  curveFunction,
  isLinearCurve,
  LINEAR_POINTS,
  MAX_CURVE_POINTS,
  MIN_CURVE_GAP,
  normalizeCurve,
} from '@photo/engine';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { IconButton } from '@photo/ui-fields';
import { RotateCcwIcon } from 'lucide-react';
import { useContext, useRef, useState } from 'react';
import { msg, useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

import { CurveBackdrop } from '../model/curve-backdrop';

const CHANNEL_NAMES: Record<CurveChannel, string> = {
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

const pathOf = (points: readonly number[]) => {
  const at = curveFunction(points);
  return Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const x = i / SAMPLES;
    return `${i ? 'L' : 'M'}${(x * 100).toFixed(2)} ${((1 - at(x)) * 100).toFixed(2)}`;
  }).join(' ');
};

const pairsOf = (points: readonly number[]) =>
  Array.from(
    { length: points.length / 2 },
    (_, i) => [points[i * 2], points[i * 2 + 1]] as const,
  );

const level = (n: number) => Math.round(n * 255);

/**
 * A tone curve per channel, as in photo editors: drag a point to bend it,
 * press on the line to add one, drag one off the box (or Delete) to remove it.
 * The two ends stay.
 * Arrow keys move the focused point by one level, Shift by ten.
 */
export function CurveControl({
  id,
  spec,
  value,
  onChange,
}: {
  id: string;
  spec: CurveProp;
  value: Curve;
  onChange: (value: Curve) => void;
}) {
  const t = useT();
  const [channel, setChannel] = useState<CurveChannel>('rgb');
  const backdrop = useContext(CurveBackdrop);
  const [active, setActive] = useState<number | null>(null);
  // A point being dragged off the box: drawn faded, removed on release.
  const [leaving, setLeaving] = useState(false);
  const areaRef = useRef<HTMLFieldSetElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const points = value[channel];
  const pairs = pairsOf(points);
  const shown = active !== null && active < pairs.length ? active : null;

  const write = (next: number[]) =>
    onChange({ ...value, [channel]: normalizeCurve(next) });

  const moveTo = (index: number, x: number, y: number) => {
    const next = [...points];
    const before = index > 0 ? points[(index - 1) * 2] + MIN_CURVE_GAP : 0;
    const after =
      index < pairs.length - 1 ? points[(index + 1) * 2] - MIN_CURVE_GAP : 1;
    next[index * 2] = clamp(x, before, after);
    next[index * 2 + 1] = clamp(y, 0, 1);
    write(next);
  };

  // The two ends stay: they set where black and white go.
  const removable = (index: number, count: number) =>
    index > 0 && index < count - 1;

  const remove = (index: number) => {
    if (!removable(index, pairs.length)) return;
    write(points.filter((_, i) => i !== index * 2 && i !== index * 2 + 1));
    setActive(null);
  };

  const pointAt = (event: { clientX: number; clientY: number }) => {
    const bounds = areaRef.current?.getBoundingClientRect();
    if (!bounds) return { x: 0, y: 0 };
    return {
      x: (event.clientX - bounds.left) / bounds.width,
      y: 1 - (event.clientY - bounds.top) / bounds.height,
    };
  };

  /** Drags point `index` of `start` until the pointer is let go. */
  const drag = (
    event: React.PointerEvent,
    start: readonly number[],
    index: number,
  ) => {
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const count = start.length / 2;
    let off = false;
    const move = (e: PointerEvent) => {
      const { x, y } = pointAt(e);
      off =
        removable(index, count) &&
        (x < -REMOVE_REACH ||
          x > 1 + REMOVE_REACH ||
          y < -REMOVE_REACH ||
          y > 1 + REMOVE_REACH);
      setLeaving(off);
      const next = [...start];
      const before = index > 0 ? start[(index - 1) * 2] + MIN_CURVE_GAP : 0;
      const after =
        index < count - 1 ? start[(index + 1) * 2] - MIN_CURVE_GAP : 1;
      next[index * 2] = clamp(x, before, after);
      next[index * 2 + 1] = clamp(y, 0, 1);
      onChange({ ...value, [channel]: normalizeCurve(next) });
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      setLeaving(false);
      if (off) {
        onChange({
          ...value,
          [channel]: normalizeCurve(
            start.filter((_, i) => i !== index * 2 && i !== index * 2 + 1),
          ),
        });
        setActive(null);
      }
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up, { once: true });
    target.addEventListener('pointercancel', up, { once: true });
  };

  // Pressing on the box adds a point on the curve there, and drags it.
  const onAreaDown = (event: React.PointerEvent) => {
    if (event.button !== 0 || event.target !== event.currentTarget) return;
    event.preventDefault();
    const { x } = pointAt(event);
    if (pairs.length >= MAX_CURVE_POINTS) return;
    const near = pairs.some(([px]) => Math.abs(px - x) < MIN_CURVE_GAP);
    if (near || x <= 0 || x >= 1) return;
    const y = curveFunction(points)(x);
    const index = pairs.findIndex(([px]) => px > x);
    const at = index === -1 ? pairs.length : index;
    const next = [...points];
    next.splice(at * 2, 0, x, y);
    onChange({ ...value, [channel]: next });
    setActive(at);
    drag(event, next, at);
    requestAnimationFrame(() => buttons.current[at]?.focus());
  };

  const onKeyDown = (index: number) => (event: React.KeyboardEvent) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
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
    const [x, y] = pairs[index];
    moveTo(index, x + dx, y + dy);
  };

  const others = CURVE_CHANNELS.filter(
    (other) => other !== channel && !isLinearCurve(value[other]),
  );

  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="flex items-center gap-1.5">
        <ToggleGroup
          aria-label={t('{name} channel', { name: t(spec.label) })}
          variant="outline"
          size="sm"
          spacing={0}
          className="min-w-0 flex-1"
          value={[channel]}
          onValueChange={(next) => {
            const picked = CURVE_CHANNELS.find((c) => c === next[0]);
            if (picked) {
              setChannel(picked);
              setActive(null);
            }
          }}
        >
          {CURVE_CHANNELS.map((option) => (
            <ToggleGroupItem
              key={option}
              value={option}
              className="flex-auto whitespace-nowrap aria-pressed:bg-brand/10 aria-pressed:text-brand"
            >
              {t(CHANNEL_NAMES[option])}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <IconButton
          label={t('Reset the {channel} curve', {
            channel: t(CHANNEL_NAMES[channel]),
          })}
          icon={<RotateCcwIcon />}
          disabled={isLinearCurve(points)}
          className="shrink-0"
          onClick={() => {
            write([...LINEAR_POINTS]);
            setActive(null);
          }}
        />
      </div>
      <fieldset
        id={id}
        ref={areaRef}
        aria-label={t('{channel} curve', {
          channel: t(CHANNEL_NAMES[channel]),
        })}
        onPointerDown={onAreaDown}
        className="relative aspect-square w-full min-w-0 touch-none rounded-lg border border-border bg-muted/40 select-none"
      >
        {backdrop ? (
          <div
            aria-hidden="true"
            data-testid="curve-backdrop"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg opacity-50"
          >
            {backdrop}
          </div>
        ) : null}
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
          {others.map((other) => (
            <path
              key={other}
              d={pathOf(value[other])}
              fill="none"
              className={cn(CHANNEL_STROKE[other], 'opacity-40')}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path
            d={pathOf(points)}
            fill="none"
            className={CHANNEL_STROKE[channel]}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {pairs.map(([x, y], index) => (
          <button
            // Points keep their order, so the place is a stable key.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={index}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            aria-roledescription={t('movable point')}
            aria-label={t(
              '{channel} curve point {index} of {count}: in {in}, out {out}',
              {
                channel: t(CHANNEL_NAMES[channel]),
                index: index + 1,
                count: pairs.length,
                in: level(x),
                out: level(y),
              },
            )}
            onFocus={() => setActive(index)}
            onBlur={() => setActive(null)}
            onKeyDown={onKeyDown(index)}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              setActive(index);
              drag(event, points, index);
            }}
            className={cn(
              'absolute size-3.5 -translate-x-1/2 translate-y-1/2 cursor-grab rounded-full border-2 border-foreground bg-background outline-none transition-opacity after:absolute after:-inset-2 after:content-[""] focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing',
              shown === index && 'bg-foreground',
              shown === index && leaving && 'opacity-30',
            )}
            style={{ left: `${x * 100}%`, bottom: `${y * 100}%` }}
          />
        ))}
      </fieldset>
      <output
        aria-live="polite"
        className="min-h-4 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
      >
        {shown === null
          ? ''
          : t('In {in} · Out {out}', {
              in: level(pairs[shown][0]),
              out: level(pairs[shown][1]),
            })}
      </output>
    </div>
  );
}
