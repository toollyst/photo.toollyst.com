'use client';

import type { Placement, Size } from '@photo/engine';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

import { hits, type PlacedItem } from '../lib/placed-items';

type CanvasPickerProps = {
  /** Topmost first. */
  items: PlacedItem[];
  image: Size;
  /** The step whose box is already on the canvas. */
  selectedId?: string;
  /** `adding`: ⇧-click, to pick it along with what is picked already. */
  onPick: (stepId: string, adding?: boolean) => void;
  /** Press and drag moves the thing pressed, as it is picked: its box where it goes. */
  onDrag?: (stepId: string, placement: Placement) => void;
  /** A click where nothing is: the selection goes. */
  onEmpty?: () => void;
  /** Steps picked together (⇧-click), outlined. */
  picked?: string[];
};

/** A press that moves less than this (in CSS px) is a click. */
const CLICK = 3;

/**
 * Click a text, image or shape on the canvas to select its step, like an
 * image editor's auto-select. Hovering one outlines it with its name. The
 * Steps window is the keyboard way to the same steps.
 */
export function CanvasPicker({
  items,
  image,
  selectedId,
  onPick,
  onDrag,
  onEmpty,
  picked = [],
}: CanvasPickerProps) {
  const t = useT();
  const [hovered, setHovered] = useState<PlacedItem | null>(null);

  const at = (event: React.MouseEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const point = {
      width: (event.clientX - bounds.left) / bounds.width,
      height: (event.clientY - bounds.top) / bounds.height,
    };
    return items.find((item) => hits(item.placement, point, image)) ?? null;
  };

  const shown = hovered && hovered.stepId !== selectedId ? hovered : null;

  return (
    <div
      aria-hidden="true"
      data-testid="canvas-picker"
      className={cn('absolute inset-0 touch-none', shown && 'cursor-move')}
      onPointerMove={(event) => {
        if (event.pointerType !== 'mouse') return;
        const hit = at(event);
        if (hit?.stepId !== hovered?.stepId) setHovered(hit);
      }}
      onPointerLeave={() => setHovered(null)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const hit = at(event);
        if (!hit) {
          onEmpty?.();
          return;
        }
        event.preventDefault();
        if (event.shiftKey) {
          onPick(hit.stepId, true);
          return;
        }
        if (hit.stepId !== selectedId) onPick(hit.stepId);
        if (!onDrag) return;
        // Picked and moved in one go, like an image editor's auto-select.
        const target = event.currentTarget;
        target.setPointerCapture(event.pointerId);
        const bounds = target.getBoundingClientRect();
        const start = { x: event.clientX, y: event.clientY };
        let moving = false;
        const move = (e: PointerEvent) => {
          const dx = e.clientX - start.x;
          const dy = e.clientY - start.y;
          if (!moving && Math.hypot(dx, dy) < CLICK) return;
          moving = true;
          setHovered(null);
          onDrag(hit.stepId, {
            ...hit.placement,
            x: hit.placement.x + dx / bounds.width,
            y: hit.placement.y + dy / bounds.height,
          });
        };
        const up = () => target.removeEventListener('pointermove', move);
        target.addEventListener('pointermove', move);
        target.addEventListener('pointerup', up, { once: true });
        target.addEventListener('pointercancel', up, { once: true });
      }}
    >
      {items
        .filter((item) => picked.includes(item.stepId))
        .map((item) => (
          <span
            key={item.stepId}
            data-testid="picked-outline"
            className="pointer-events-none absolute outline-2 outline-brand outline-dashed"
            style={{
              left: `${item.placement.x * 100}%`,
              top: `${item.placement.y * 100}%`,
              width: `${item.placement.width * 100}%`,
              height: `${item.placement.height * 100}%`,
              transform: `rotate(${item.placement.rotation}deg)`,
            }}
          />
        ))}
      {shown ? (
        <span
          className="pointer-events-none absolute outline-1 outline-brand outline-solid"
          style={{
            left: `${shown.placement.x * 100}%`,
            top: `${shown.placement.y * 100}%`,
            width: `${shown.placement.width * 100}%`,
            height: `${shown.placement.height * 100}%`,
            transform: `rotate(${shown.placement.rotation}deg)`,
          }}
        >
          <span className="absolute bottom-full left-0 mb-1 rounded-md bg-brand px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-brand-foreground">
            {t(shown.name)}
          </span>
        </span>
      ) : null}
    </div>
  );
}
