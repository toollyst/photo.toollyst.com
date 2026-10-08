'use client';

import { useT } from '@photo/editor';
import type { PathEnd, PathPoint, Rect, Size, Stroke } from '@photo/engine';
import { cn } from '@photo/ui/lib/utils';
import { useRef, useState } from 'react';

import { isShapeTool, type ShapeTool, useCanvasTools } from '../model/tools';
import { type PenEnd, PenOverlay } from './pen-overlay';

/** A drag shorter than this (in 0–1 units) is a click: the shape gets a default size. */
const CLICK = 0.01;
/** Points closer than this (in CSS px) are one point, so strokes stay light. */
const STEP = 2;

type Drawing =
  | { kind: 'shape'; from: [number, number]; to: [number, number] }
  | { kind: 'stroke'; points: number[] };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Catches presses on the photo for the chosen tool: a click places text, a
 * drag draws a shape, a stroke paints or erases. Points are in 0–1 units of
 * the picture, so they land on the same pixels at any size.
 */
export function DrawOverlay({
  image,
  penEnds,
  onText,
  onShape,
  onStroke,
  onPath,
}: {
  /** The picture under the overlay, for the brush's size on screen. */
  image: Size;
  /** Open ends of the selected path, where the pen carries it on. */
  penEnds?: PenEnd[];
  onText: (point: { x: number; y: number }) => void;
  onShape: (shape: ShapeTool, rect: Rect) => void;
  onStroke: (stroke: Stroke) => void;
  onPath: (
    points: PathPoint[],
    closed: boolean,
    from?: { subpath: number; end: PathEnd },
  ) => void;
}) {
  const t = useT();
  const { tool, color, size, soft, shapeColor } = useCanvasTools();
  const area = useRef<HTMLDivElement>(null);
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [box, setBox] = useState({ width: 1, height: 1 });
  if (tool === 'move') return null;
  if (tool === 'pen') {
    return <PenOverlay color={shapeColor} ends={penEnds} onPath={onPath} />;
  }

  const pointOf = (event: { clientX: number; clientY: number }) => {
    const bounds = area.current?.getBoundingClientRect();
    if (!bounds) return [0, 0] as [number, number];
    return [
      (event.clientX - bounds.left) / bounds.width,
      (event.clientY - bounds.top) / bounds.height,
    ] as [number, number];
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = event.currentTarget.getBoundingClientRect();
    setBox({ width: bounds.width, height: bounds.height });
    const start = pointOf(event);
    if (tool === 'text') {
      onText({ x: clamp01(start[0]), y: clamp01(start[1]) });
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    let current: Drawing = isShapeTool(tool)
      ? { kind: 'shape', from: start, to: start }
      : { kind: 'stroke', points: [...start] };
    setDrawing(current);
    let last = { x: event.clientX, y: event.clientY };
    const target = event.currentTarget;
    const move = (e: PointerEvent) => {
      if (current.kind === 'shape') {
        current = { ...current, to: pointOf(e) };
      } else {
        if (Math.hypot(e.clientX - last.x, e.clientY - last.y) < STEP) return;
        last = { x: e.clientX, y: e.clientY };
        current = { ...current, points: [...current.points, ...pointOf(e)] };
      }
      setDrawing(current);
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      setDrawing(null);
      if (current.kind === 'stroke') {
        onStroke({
          erase: tool === 'eraser',
          size,
          points: current.points,
          ...(tool === 'brush' ? { color } : {}),
          ...(soft ? { soft } : {}),
        });
        return;
      }
      if (!isShapeTool(tool)) return;
      const [x1, y1] = current.from;
      const [x2, y2] = current.to;
      const click = Math.abs(x2 - x1) < CLICK && Math.abs(y2 - y1) < CLICK;
      const rect = click
        ? { x: x1 - 0.15, y: y1 - 0.15, width: 0.3, height: 0.3 }
        : {
            x: Math.min(x1, x2),
            y: Math.min(y1, y2),
            width: Math.abs(x2 - x1),
            height: Math.abs(y2 - y1),
          };
      onShape(tool, rect);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up, { once: true });
    target.addEventListener('pointercancel', up, { once: true });
  };

  // The brush on screen: its size is in % of the photo's short side.
  const scale = box.width / image.width;
  const brushPx =
    (size / 100) * Math.min(image.width, image.height) * (scale || 1);

  return (
    <div
      ref={area}
      role="application"
      aria-label={
        tool === 'text'
          ? t('Click to place text')
          : isShapeTool(tool)
            ? t('Drag to draw a shape')
            : tool === 'eraser'
              ? t('Drag to erase paint')
              : t('Drag to paint')
      }
      onPointerDown={onPointerDown}
      className={cn(
        'absolute inset-0 z-10 touch-none select-none',
        tool === 'text' ? 'cursor-text' : 'cursor-crosshair',
      )}
    >
      {drawing ? (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full overflow-visible"
          viewBox={`0 0 ${box.width} ${box.height}`}
        >
          {drawing.kind === 'shape' ? (
            (() => {
              const [x1, y1] = drawing.from;
              const [x2, y2] = drawing.to;
              const x = Math.min(x1, x2) * box.width;
              const y = Math.min(y1, y2) * box.height;
              const w = Math.abs(x2 - x1) * box.width;
              const h = Math.abs(y2 - y1) * box.height;
              if (tool === 'line') {
                return (
                  <line
                    x1={x1 * box.width}
                    y1={y1 * box.height}
                    x2={x2 * box.width}
                    y2={y2 * box.height}
                    stroke={shapeColor}
                    strokeWidth={3}
                  />
                );
              }
              return tool === 'ellipse' ? (
                <ellipse
                  cx={x + w / 2}
                  cy={y + h / 2}
                  rx={w / 2}
                  ry={h / 2}
                  fill={shapeColor}
                  fillOpacity={0.6}
                  className="stroke-white"
                  strokeDasharray="4 3"
                />
              ) : (
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  fill={shapeColor}
                  fillOpacity={0.6}
                  className="stroke-white"
                  strokeDasharray="4 3"
                />
              );
            })()
          ) : (
            <polyline
              points={drawing.points
                .map((n, i) => (i % 2 ? n * box.height : n * box.width))
                .join(' ')}
              fill="none"
              stroke={tool === 'eraser' ? 'white' : color}
              strokeOpacity={tool === 'eraser' ? 0.6 : 1}
              strokeWidth={brushPx}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
      ) : null}
    </div>
  );
}
