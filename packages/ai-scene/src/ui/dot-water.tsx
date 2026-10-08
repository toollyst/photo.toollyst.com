'use client';

import { cn } from '@photo/ui/lib/utils';
import { useEffect, useRef } from 'react';

import { drawWater } from '../draw/water';
import { type Frame, prefersReducedMotion, useCanvasFrames } from '../frames';
import { advance, ripple, stepDrops } from '../motion';
import { scenePalette } from '../theme';

/**
 * The water along the bottom, where the AI's words rise: the editor's dot
 * grid comes alive and lights up only in an oval around the words. It
 * rises while `open` and settles back into the plain grid when not. Place
 * it along the bottom of the window (the design: full width, 42% of the
 * window's height); `gridLeft` and `gridTop` say where the editor's dot
 * grid starts on screen, so the water's dots fall on it.
 */
export function DotWater({
  open = true,
  gridLeft = 0,
  gridTop = 48,
  className,
}: {
  open?: boolean;
  gridLeft?: number;
  gridTop?: number;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const risen = useRef({ level: 0, last: -1 });
  const wasOpen = useRef(false);

  // A ring where it opens.
  useEffect(() => {
    if (open && !wasOpen.current) ripple(0.5, 0.12, 0.6);
    wasOpen.current = open;
  }, [open]);

  useCanvasFrames(
    canvas,
    ({ context, canvas: element, now, width, height, px }: Frame) => {
      advance(now);
      const state = risen.current;
      const dt = state.last < 0 ? 0 : Math.min(0.1, (now - state.last) / 1000);
      state.last = now;
      const target = open ? 1 : 0;
      // Without motion it is simply there.
      state.level = prefersReducedMotion()
        ? target
        : state.level + (target - state.level) * (1 - Math.exp(-dt * 2.4));
      stepDrops(now, state.level);
      if (state.level < 0.004) return;
      const box = element.getBoundingClientRect();
      drawWater(
        context,
        {
          width: window.innerWidth,
          height: window.innerHeight,
          left: box.left,
          top: box.top,
          canvasWidth: width,
          canvasHeight: height,
          gridLeft,
          gridTop,
          px,
        },
        state.level,
        scenePalette(),
      );
    },
    { animate: true, maxPx: 1.5 },
  );

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className={cn('pointer-events-none block', className)}
    />
  );
}
