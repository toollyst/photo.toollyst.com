'use client';

import { cn } from '@photo/editor';
import type { Size } from '@photo/engine';
import { type Ref, useImperativeHandle, useRef } from 'react';

import type { XY } from '../../../shared/lib/drag-on-stage';
import { usePxBrush } from '../../../shared/model/px-brush';
import type { BrushTool } from '../model/settings';

export type RingHandle = {
  /** Puts the ring where the brush is, in pixels of the picture, and the cross where it copies from, 0–1; null: nowhere. */
  put: (at: XY | null, more: { cross: XY | null }) => void;
};

const ARM = 'absolute bg-white shadow-[0_0_0_1px_black]';

/** The brush on the photo: as wide as it paints, nothing in its middle; and the cross where it copies from. */
export function BrushRing({
  ref,
  tool,
  frame,
  hidden = false,
  back = false,
}: {
  ref: Ref<RingHandle>;
  tool: BrushTool;
  frame: Size;
  hidden?: boolean;
  /** It takes back: a line across says so on its edge. */
  back?: boolean;
}) {
  const ring = useRef<HTMLSpanElement>(null);
  const cross = useRef<HTMLSpanElement>(null);
  const size = usePxBrush(tool, Math.min(frame.width, frame.height));
  useImperativeHandle(ref, () => ({
    put: (at, { cross: from }) => {
      const place = (element: HTMLElement | null, to: XY | null) => {
        if (!element) return;
        element.style.opacity = to ? '1' : '0';
        if (!to) return;
        element.style.left = `${100 * to.x}%`;
        element.style.top = `${100 * to.y}%`;
      };
      place(
        ring.current,
        at && { x: at.x / frame.width, y: at.y / frame.height },
      );
      place(cross.current, from);
    },
  }));
  return (
    <>
      <span
        ref={cross}
        aria-hidden="true"
        data-source-cross
        style={{ opacity: 0 }}
        className="pointer-events-none absolute size-4 -translate-1/2"
      >
        <span className={cn(ARM, 'top-0 left-1.75 h-4 w-0.5')} />
        <span className={cn(ARM, 'top-1.75 left-0 h-0.5 w-4')} />
      </span>
      <span
        ref={ring}
        aria-hidden="true"
        data-brush-ring={back ? 'back' : 'paint'}
        style={{
          opacity: 0,
          width: `${(100 * size) / frame.width}%`,
          height: `${(100 * size) / frame.height}%`,
        }}
        className={cn(
          'pointer-events-none absolute -translate-1/2 rounded-full border border-white shadow-[0_0_0_1px_black]',
          back && 'border-dashed',
          hidden && 'invisible',
        )}
      />
    </>
  );
}
