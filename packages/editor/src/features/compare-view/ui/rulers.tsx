'use client';

import type { Rect, Size } from '@photo/engine';
import { useEffect, useState } from 'react';

/** Thickness of a ruler, in screen pixels. It fits in the stage's padding. */
const RULER = 20;
/** Fewest screen pixels between two numbered ticks. */
const MIN_LABEL_GAP = 56;

type Box = { left: number; top: number; width: number; height: number };

/** Numbered ticks every 1, 2 or 5 × 10ⁿ image pixels, whichever leaves room. */
function tickSteps(scale: number) {
  for (let power = 0; ; power++) {
    for (const base of [1, 2, 5]) {
      const major = base * 10 ** power;
      if (major * scale >= MIN_LABEL_GAP) {
        const minor = major / (base === 2 ? 4 : 5);
        return { major, minor: Math.max(minor, 1) };
      }
    }
  }
}

type Tick = { at: number; value: number; major: boolean };

/** Ticks along one axis, at screen positions from `from` to `to`. */
function ticks(offset: number, scale: number, from: number, to: number) {
  const { major, minor } = tickSteps(scale);
  const first = Math.ceil((from - offset) / scale / minor) * minor;
  const out: Tick[] = [];
  for (let value = first; offset + value * scale <= to; value += minor) {
    out.push({
      at: offset + value * scale,
      value,
      major: Math.abs(value / major - Math.round(value / major)) < 1e-6,
    });
  }
  return out;
}

type RulersProps = {
  /** The stage the rulers line, to follow the pointer over it. */
  stage: HTMLElement | null;
  stageSize: Size;
  /** Where the image is drawn on the stage. */
  box: Box;
  /** The image's own size, in pixels: the rulers count these. */
  image: Size;
  /** A part of the image to mark on both rulers, in 0–1 units. */
  highlight?: Rect | null;
};

/**
 * Rulers along the top and left of the stage, in pixels of the image, like
 * an image editor's. They mark the selected box and follow the pointer.
 */
export function Rulers({
  stage,
  stageSize,
  box,
  image,
  highlight,
}: RulersProps) {
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!stage) return;
    const move = (event: PointerEvent) => {
      const bounds = stage.getBoundingClientRect();
      setPointer({
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
      });
    };
    const leave = () => setPointer(null);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerleave', leave);
    return () => {
      stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerleave', leave);
    };
  }, [stage]);

  const scale = box.width / image.width;
  const across = ticks(box.left, scale, RULER, stageSize.width);
  const down = ticks(box.top, scale, RULER, stageSize.height);
  const mark = highlight
    ? {
        x: box.left + highlight.x * box.width,
        y: box.top + highlight.y * box.height,
        width: highlight.width * box.width,
        height: highlight.height * box.height,
      }
    : null;
  const label = (value: number) =>
    // Whole pixels; a step under 1 px never happens, as ticks are ≥ 1 px apart.
    String(Math.round(value));

  return (
    <div
      aria-hidden="true"
      data-testid="rulers"
      className="pointer-events-none absolute inset-0 z-10 font-mono text-(length:--text-tick) text-muted-foreground select-none"
    >
      <svg
        aria-hidden="true"
        className="absolute top-0 left-0 border-b bg-sidebar/95"
        width={stageSize.width}
        height={RULER}
      >
        {mark ? (
          <rect
            x={mark.x}
            y={0}
            width={mark.width}
            height={RULER}
            className="fill-brand/15"
          />
        ) : null}
        {across.map((tick) => (
          <g key={tick.value}>
            <line
              x1={tick.at}
              x2={tick.at}
              y1={tick.major ? 4 : RULER - 5}
              y2={RULER}
              stroke="currentColor"
              strokeOpacity={tick.major ? 0.7 : 0.4}
            />
            {tick.major && tick.at + 3 + 30 <= stageSize.width ? (
              <text x={tick.at + 3} y={10} fill="currentColor">
                {label(tick.value)}
              </text>
            ) : null}
          </g>
        ))}
        {pointer && pointer.x > RULER ? (
          <line
            x1={pointer.x}
            x2={pointer.x}
            y1={0}
            y2={RULER}
            className="stroke-brand"
          />
        ) : null}
      </svg>
      <svg
        aria-hidden="true"
        className="absolute top-0 left-0 border-r bg-sidebar/95"
        width={RULER}
        height={stageSize.height}
      >
        {mark ? (
          <rect
            x={0}
            y={mark.y}
            width={RULER}
            height={mark.height}
            className="fill-brand/15"
          />
        ) : null}
        {down.map((tick) => (
          <g key={tick.value}>
            <line
              y1={tick.at}
              y2={tick.at}
              x1={tick.major ? 4 : RULER - 5}
              x2={RULER}
              stroke="currentColor"
              strokeOpacity={tick.major ? 0.7 : 0.4}
            />
            {tick.major && tick.at + 3 + 30 <= stageSize.height ? (
              <text
                x={0}
                y={0}
                fill="currentColor"
                transform={`translate(10 ${tick.at + 3}) rotate(90)`}
              >
                {label(tick.value)}
              </text>
            ) : null}
          </g>
        ))}
        {pointer && pointer.y > RULER ? (
          <line
            y1={pointer.y}
            y2={pointer.y}
            x1={0}
            x2={RULER}
            className="stroke-brand"
          />
        ) : null}
      </svg>
      {/* The corner where the rulers meet. */}
      <span
        className="absolute top-0 left-0 border-r border-b bg-sidebar"
        style={{ width: RULER, height: RULER }}
      />
    </div>
  );
}
