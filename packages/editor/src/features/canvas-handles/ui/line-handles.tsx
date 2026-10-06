'use client';

import { clamp, type Line, type Size } from '@photo/engine';
import { useRef } from 'react';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

type Grip = 'start' | 'end' | 'move';

type LineHandlesProps = {
  line: Line;
  /** The image the line is on, in pixels, so the guides cross it square. */
  image: Size;
  label: string;
  onChange: (line: Line) => void;
};

const point = (value: number) => clamp(value, 0, 1);

/**
 * A gradient's two points, as in a photo editor: a solid guide where the
 * effect is full, a dashed one where it has faded out. Drag either point, or
 * the middle to move both. Arrow keys move the focused point.
 */
export function LineHandles({
  line,
  image,
  label,
  onChange,
}: LineHandlesProps) {
  const t = useT();
  const areaRef = useRef<HTMLDivElement>(null);
  const { width, height } = image;
  const x1 = line.x1 * width;
  const y1 = line.y1 * height;
  const x2 = line.x2 * width;
  const y2 = line.y2 * height;
  // Guides across the photo, square to the line, through each point.
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const reach = (width + height) * 2;
  const nx = (-(y2 - y1) / length) * reach;
  const ny = ((x2 - x1) / length) * reach;

  const startDrag = (grip: Grip) => (event: React.PointerEvent) => {
    const area = areaRef.current;
    if (!area || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    target.focus();
    const bounds = area.getBoundingClientRect();
    const start = line;
    const at = (e: { clientX: number; clientY: number }) => ({
      x: (e.clientX - bounds.left) / bounds.width,
      y: (e.clientY - bounds.top) / bounds.height,
    });
    const origin = at(event);
    const move = (e: PointerEvent) => {
      const p = at(e);
      if (grip === 'start')
        onChange({ ...start, x1: point(p.x), y1: point(p.y) });
      else if (grip === 'end')
        onChange({ ...start, x2: point(p.x), y2: point(p.y) });
      else {
        const dx = p.x - origin.x;
        const dy = p.y - origin.y;
        onChange({
          x1: start.x1 + dx,
          y1: start.y1 + dy,
          x2: start.x2 + dx,
          y2: start.y2 + dy,
        });
      }
    };
    target.addEventListener('pointermove', move);
    target.addEventListener(
      'pointerup',
      () => target.removeEventListener('pointermove', move),
      { once: true },
    );
  };

  const onKeyDown = (grip: Grip) => (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 0.1 : 0.01;
    const dx =
      event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy =
      event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    const next = { ...line };
    if (grip !== 'end') {
      next.x1 = point(line.x1 + dx);
      next.y1 = point(line.y1 + dy);
    }
    if (grip !== 'start') {
      next.x2 = point(line.x2 + dx);
      next.y2 = point(line.y2 + dy);
    }
    onChange(next);
  };

  const grip = (
    which: Grip,
    x: number,
    y: number,
    name: string,
    dot: string,
  ) => (
    <button
      type="button"
      aria-roledescription={t('movable point')}
      aria-label={name}
      onPointerDown={startDrag(which)}
      onKeyDown={onKeyDown(which)}
      className="group absolute grid size-8 -translate-1/2 cursor-grab place-items-center rounded-full outline-none active:cursor-grabbing"
      style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
    >
      <span
        className={cn(
          'block rounded-full border-2 border-white shadow-sm ring-brand group-focus-visible:ring-2',
          dot,
        )}
      />
    </button>
  );

  return (
    <div
      ref={areaRef}
      data-testid="line-handles"
      className="absolute inset-0 touch-none select-none"
    >
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full overflow-hidden"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
      >
        <g
          fill="none"
          className="stroke-white [filter:drop-shadow(0_0_1px_rgb(0_0_0/0.8))]"
        >
          <line
            x1={x1 - nx}
            y1={y1 - ny}
            x2={x1 + nx}
            y2={y1 + ny}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={x2 - nx}
            y1={y2 - ny}
            x2={x2 + nx}
            y2={y2 + ny}
            strokeWidth={1.5}
            strokeDasharray="6 4"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            strokeWidth={1}
            strokeOpacity={0.7}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      </svg>
      {grip(
        'move',
        (line.x1 + line.x2) / 2,
        (line.y1 + line.y2) / 2,
        t('{label} middle, moves both points. Arrow keys move it.', { label }),
        'size-2.5 bg-white/80',
      )}
      {grip(
        'start',
        line.x1,
        line.y1,
        t('{label} full effect point. Arrow keys move it.', { label }),
        'size-3.5 bg-brand',
      )}
      {grip(
        'end',
        line.x2,
        line.y2,
        t('{label} faded out point. Arrow keys move it.', { label }),
        'size-3.5 bg-white',
      )}
    </div>
  );
}
