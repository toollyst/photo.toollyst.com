'use client';

import { type Rect, rulerTicks, type Size, type Unit } from '@photo/engine';
import { useEffect, useMemo, useRef } from 'react';

import { cn } from '../../../shared/lib/utils';

/** Thickness of a ruler, in screen pixels. It fits in the stage's padding. */
export const RULER = 20;
/** The least room a number needs after its mark. */
const NUMBER_ROOM = 30;

type Box = { left: number; top: number; width: number; height: number };

/** A place marked on a ruler that can be taken: a guide's. */
export type RulerMark = { id: string; axis: 'x' | 'y'; at: number };

/** What of the rulers a press is on: the one over the picture, the one beside it, where they meet, or a mark. */
export type RulerPress = 'top' | 'left' | 'corner' | RulerMark;

export type StageRulers = {
  /** What they count in (pixels when none), at `ppi` pixels an inch. */
  unit?: Unit;
  ppi?: number;
  /** The picture's pixel they count from; its top left when none. */
  zero?: { x: number; y: number };
  /** A part of the image to mark on both rulers, in 0–1 units. */
  highlight?: Rect | null;
  marks?: readonly RulerMark[];
  /** The mark in hand. */
  picked?: string | null;
  /** How far down the stage they begin, under what lies over its top. */
  top?: number;
  /** Hears of presses on them; without it they are only looked at. */
  onPress?: (on: RulerPress, event: React.PointerEvent<HTMLElement>) => void;
  /** Pressed twice where they meet. */
  onReset?: () => void;
};

/**
 * Rulers along the top and left of the stage, in the document's units, like
 * an image editor's. They mark the selected box and follow the pointer; a
 * guide is pulled out of them and taken by its mark.
 */
export function Rulers({
  stage,
  stageSize,
  box,
  image,
  unit = 'px',
  ppi,
  zero,
  highlight,
  marks = [],
  picked,
  top = 0,
  onPress,
  onReset,
}: {
  /** The stage the rulers line, to follow the pointer over it. */
  stage: HTMLElement | null;
  stageSize: Size;
  /** Where the image is drawn on the stage. */
  box: Box;
  /** The image's own size, in pixels. */
  image: Size;
} & StageRulers) {
  const across = useRef<HTMLSpanElement>(null);
  const down = useRef<HTMLSpanElement>(null);
  // The pointer is followed without drawing the rulers again.
  useEffect(() => {
    if (!stage) return;
    const at = (x: number | null, y: number | null) => {
      for (const [line, place, start] of [
        [across.current, x, 0],
        [down.current, y, top],
      ] as const) {
        if (!line) continue;
        line.hidden = place === null || place < start + RULER;
        const to = place ?? 0;
        line.style.transform =
          line === across.current
            ? `translateX(${to}px)`
            : `translateY(${to - start}px)`;
      }
    };
    const move = (event: PointerEvent) => {
      const bounds = stage.getBoundingClientRect();
      at(event.clientX - bounds.left, event.clientY - bounds.top);
    };
    const leave = () => at(null, null);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerleave', leave);
    return () => {
      stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerleave', leave);
    };
  }, [stage, top]);

  const [scaleX, scaleY] = [box.width / image.width, box.height / image.height];
  const sides = [
    {
      axis: 'x',
      scale: scaleX,
      offset: box.left,
      length: image.width,
      from: RULER,
      to: stageSize.width,
      pointer: across,
    },
    {
      axis: 'y',
      scale: scaleY,
      offset: box.top,
      length: image.height,
      from: top + RULER,
      to: stageSize.height,
      pointer: down,
    },
  ] as const;
  const press = (on: RulerPress) =>
    onPress
      ? (event: React.PointerEvent<HTMLElement>) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          onPress(on, event);
        }
      : undefined;
  return (
    <div
      aria-hidden="true"
      data-testid="rulers"
      className="pointer-events-none absolute inset-0 z-10 font-mono text-(length:--text-tick) text-muted-foreground select-none"
    >
      {sides.map(({ axis, scale, offset, length, from, to, pointer }) => {
        const flat = axis === 'x';
        const place = (at: number) => offset + at * scale;
        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: a hand's way; keys add and set guides by number in their part
          <div
            key={axis}
            data-ruler={axis}
            className={cn(
              'absolute overflow-hidden bg-sidebar/95',
              flat ? 'left-0 border-b' : 'left-0 border-r',
              onPress && 'pointer-events-auto touch-none',
              onPress && (flat ? 'cursor-row-resize' : 'cursor-col-resize'),
            )}
            style={
              flat
                ? { top, width: stageSize.width, height: RULER }
                : {
                    top,
                    width: RULER,
                    height: Math.max(0, stageSize.height - top),
                  }
            }
            onPointerDown={press(flat ? 'top' : 'left')}
          >
            <Marks
              axis={axis}
              unit={unit}
              ppi={ppi}
              length={length}
              scale={scale}
              offset={flat ? offset : offset - top}
              zero={zero?.[axis] ?? 0}
              from={from - (flat ? 0 : top)}
              to={to - (flat ? 0 : top)}
            />
            {highlight ? (
              <span
                data-ruler-selected
                className={cn(
                  'absolute bg-brand/15',
                  flat ? 'inset-y-0' : 'inset-x-0',
                )}
                style={
                  flat
                    ? {
                        left: place(highlight.x * length),
                        width: highlight.width * length * scale,
                      }
                    : {
                        top: place(highlight.y * length) - top,
                        height: highlight.height * length * scale,
                      }
                }
              />
            ) : null}
            <span
              ref={pointer}
              hidden
              className={cn(
                'absolute top-0 left-0 bg-brand',
                flat ? 'h-full w-px' : 'h-px w-full',
              )}
            />
          </div>
        );
      })}
      {marks.map((mark) => {
        const flat = mark.axis === 'x';
        const at = flat
          ? box.left + mark.at * scaleX
          : box.top + mark.at * scaleY;
        if (at < (flat ? 0 : top) + RULER) return null;
        if (at > (flat ? stageSize.width : stageSize.height)) return null;
        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: as the ruler it is on
          <span
            key={mark.id}
            data-guide-mark={mark.id}
            // Wider than it looks, more so for a finger.
            className={cn(
              'pointer-events-auto absolute touch-none',
              flat
                ? 'w-3 -translate-x-1/2 cursor-col-resize pointer-coarse:w-11'
                : 'h-3 -translate-y-1/2 cursor-row-resize pointer-coarse:h-11',
            )}
            style={
              flat
                ? { left: at, top, height: RULER }
                : { top: at, left: 0, width: RULER }
            }
            onPointerDown={press(mark)}
          >
            <span
              className={cn(
                'absolute bg-brand',
                flat
                  ? 'bottom-0 left-1/2 h-2.5 w-1.5 -translate-x-1/2 rounded-t-xs'
                  : 'top-1/2 right-0 h-1.5 w-2.5 -translate-y-1/2 rounded-l-xs',
                mark.id === picked && 'ring-2 ring-brand/40',
              )}
            />
          </span>
        );
      })}
      {/* The corner where the rulers meet: their zero is pulled out of it. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: as the rulers */}
      <span
        data-ruler-corner
        className={cn(
          'absolute left-0 grid place-items-center border-r border-b bg-sidebar text-(length:--text-tick)',
          onPress && 'pointer-events-auto cursor-crosshair touch-none',
        )}
        style={{ top, width: RULER, height: RULER }}
        onPointerDown={press('corner')}
        onDoubleClick={onReset}
      >
        {unit}
      </span>
    </div>
  );
}

/** One ruler's marks and numbers, drawn as one path of each length. */
function Marks({
  axis,
  unit,
  ppi,
  length,
  scale,
  offset,
  zero,
  from,
  to,
}: {
  axis: 'x' | 'y';
  unit: Unit;
  ppi?: number;
  length: number;
  scale: number;
  offset: number;
  zero: number;
  from: number;
  to: number;
}) {
  const ticks = useMemo(
    () => rulerTicks({ unit, ppi, length, scale, offset, zero, from, to }),
    [unit, ppi, length, scale, offset, zero, from, to],
  );
  const flat = axis === 'x';
  const reach = { numbered: 4, half: RULER - 8, small: RULER - 5 };
  const path = ticks
    .map(({ at, size }) =>
      flat
        ? `M${at} ${reach[size]}V${RULER}`
        : `M${reach[size]} ${at}H${RULER}`,
    )
    .join('');
  return (
    <svg
      aria-hidden="true"
      data-ruler-marks={ticks.length}
      className="absolute inset-0 size-full"
    >
      <path d={path} className="stroke-current opacity-50" />
      {ticks.map(({ at, value, size }) =>
        size === 'numbered' && at + 3 + NUMBER_ROOM <= to ? (
          <text
            key={value}
            data-tick={value}
            data-at={at}
            x={flat ? at + 3 : 0}
            y={flat ? 10 : 0}
            fill="currentColor"
            transform={flat ? undefined : `translate(10 ${at + 3}) rotate(90)`}
          >
            {value}
          </text>
        ) : null,
      )}
    </svg>
  );
}
