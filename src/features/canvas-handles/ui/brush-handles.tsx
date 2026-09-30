'use client';

import type { Size, Stroke } from '@photo/engine';
import { BrushIcon, EraserIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Slider } from '@/src/shared/ui/shadcn/slider';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@/src/shared/ui/shadcn/toggle-group';
import { BRUSH_SIZE, useBrush } from '../model/brush';

type BrushHandlesProps = {
  strokes: Stroke[];
  /** The image painted on, in pixels. */
  image: Size;
  label: string;
  /** Called once per stroke, when the pointer lifts. */
  onStroke: (strokes: Stroke[]) => void;
};

/** Points closer than this (in 0–1 of the shorter side) add nothing to a stroke. */
const MIN_GAP = 0.003;

const round = (n: number) => Math.round(n * 10000) / 10000;

function StrokePath({
  stroke,
  image,
  color,
}: {
  stroke: Stroke;
  image: Size;
  color: string;
}) {
  const { points } = stroke;
  const width = (stroke.size / 100) * Math.min(image.width, image.height);
  const d = points
    .map(
      (value, i) =>
        `${i % 2 ? '' : i ? 'L' : 'M'}${value * (i % 2 ? image.height : image.width)}`,
    )
    .join(' ');
  return points.length === 2 ? (
    <circle
      cx={points[0] * image.width}
      cy={points[1] * image.height}
      r={width / 2}
      fill={color}
    />
  ) : (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/**
 * Paints a brush mask on the photo, with a mouse, pen or finger. The painted
 * area shows tinted; each stroke is one undo.
 */
export function BrushHandles({
  strokes,
  image,
  label,
  onStroke,
}: BrushHandlesProps) {
  const areaRef = useRef<HTMLDivElement>(null);
  const maskId = useId();
  const { erase, size, setErase, setSize } = useBrush();
  const [live, setLive] = useState<Stroke | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const shorter = Math.min(image.width, image.height);

  const at = (event: { clientX: number; clientY: number }) => {
    const bounds = areaRef.current?.getBoundingClientRect();
    if (!bounds) return null;
    return {
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height,
    };
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    const p = at(event);
    if (!p) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const points = [round(p.x), round(p.y)];
    const stroke: Stroke = { erase, size, points };
    setLive({ ...stroke });
    const move = (e: PointerEvent) => {
      const q = at(e);
      if (!q) return;
      setCursor(q);
      const lx = points[points.length - 2];
      const ly = points[points.length - 1];
      const gap = Math.hypot(
        ((q.x - lx) * image.width) / shorter,
        ((q.y - ly) * image.height) / shorter,
      );
      if (gap < MIN_GAP) return;
      points.push(round(q.x), round(q.y));
      setLive({ ...stroke, points: [...points] });
    };
    const end = () => {
      target.removeEventListener('pointermove', move);
      setLive(null);
      onStroke([...strokes, { ...stroke, points: [...points] }]);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end, { once: true });
    target.addEventListener(
      'pointercancel',
      () => {
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', end);
        setLive(null);
      },
      { once: true },
    );
  };

  // The brush circle, as a share of the shown photo's width.
  const diameter = (size / 100) * (shorter / image.width) * 100;
  const shown = live ? [...strokes, live] : strokes;

  return (
    <div
      ref={areaRef}
      role="application"
      aria-roledescription="brush mask"
      aria-label={`${label}. Paint where the layer shows; Erase takes it back.`}
      data-testid="brush-handles"
      data-strokes={strokes.length}
      className="absolute inset-0 cursor-none touch-none select-none"
      onPointerDown={onPointerDown}
      onPointerMove={(event) => setCursor(at(event))}
      onPointerLeave={() => setCursor(null)}
    >
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full"
        viewBox={`0 0 ${image.width} ${image.height}`}
        preserveAspectRatio="none"
      >
        <mask id={maskId}>
          {shown.map((stroke, i) => (
            <StrokePath
              // Strokes are only ever added or cleared, so the index is stable.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              key={i}
              stroke={stroke}
              image={image}
              color={stroke.erase ? 'black' : 'white'}
            />
          ))}
        </mask>
        <rect
          width={image.width}
          height={image.height}
          mask={`url(#${maskId})`}
          className="fill-brand/45"
        />
      </svg>
      {cursor ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute aspect-square -translate-1/2 rounded-full border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.45)]"
          style={{
            left: `${cursor.x * 100}%`,
            top: `${cursor.y * 100}%`,
            width: `${diameter}%`,
          }}
        />
      ) : null}
      <div
        data-testid="brush-bar"
        className="absolute bottom-2 left-1/2 flex w-max -translate-x-1/2 cursor-default items-center gap-2 rounded-full border bg-background/95 p-1 pr-3 shadow-md"
        onPointerDown={(event) => event.stopPropagation()}
        onPointerMove={(event) => {
          event.stopPropagation();
          setCursor(null);
        }}
      >
        <ToggleGroup
          aria-label="Brush"
          variant="outline"
          size="sm"
          spacing={0}
          value={[erase ? 'erase' : 'paint']}
          onValueChange={(next) => {
            if (next[0]) setErase(next[0] === 'erase');
          }}
        >
          <ToggleGroupItem
            value="paint"
            className="rounded-l-full whitespace-nowrap aria-pressed:bg-brand/10 aria-pressed:text-brand"
          >
            <BrushIcon />
            Paint
          </ToggleGroupItem>
          <ToggleGroupItem
            value="erase"
            className="rounded-r-full whitespace-nowrap aria-pressed:bg-brand/10 aria-pressed:text-brand"
          >
            <EraserIcon />
            Erase
          </ToggleGroupItem>
        </ToggleGroup>
        <Slider
          aria-label="Brush size"
          value={size}
          min={BRUSH_SIZE.min}
          max={BRUSH_SIZE.max}
          step={1}
          onValueChange={(next) =>
            setSize(Array.isArray(next) ? next[0] : next)
          }
          className="shrink-0 data-horizontal:w-20"
        />
      </div>
    </div>
  );
}
