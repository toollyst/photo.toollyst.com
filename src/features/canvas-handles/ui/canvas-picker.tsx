'use client';

import type { Size } from '@photo/engine';
import { useState } from 'react';
import { cn } from '@/src/shared/lib/utils';

import { hits, type PlacedItem } from '../lib/placed-items';

type CanvasPickerProps = {
  /** Topmost first. */
  items: PlacedItem[];
  image: Size;
  /** The step whose box is already on the canvas. */
  selectedId?: string;
  onPick: (stepId: string) => void;
};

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
}: CanvasPickerProps) {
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
      className={cn('absolute inset-0', shown && 'cursor-pointer')}
      onPointerMove={(event) => {
        if (event.pointerType !== 'mouse') return;
        const hit = at(event);
        if (hit?.stepId !== hovered?.stepId) setHovered(hit);
      }}
      onPointerLeave={() => setHovered(null)}
      onClick={(event) => {
        const hit = at(event);
        if (hit && hit.stepId !== selectedId) onPick(hit.stepId);
      }}
    >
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
            {shown.name}
          </span>
        </span>
      ) : null}
    </div>
  );
}
