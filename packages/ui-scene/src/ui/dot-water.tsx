'use client';

import { cn } from '@photo/ui/lib/utils';
import { type RefObject, useEffect, useRef } from 'react';

import { drawWater } from '../draw/water';
import { type Frame, prefersReducedMotion, useCanvasFrames } from '../frames';
import { advance, ripple, stepDrops } from '../motion';
import { scenePalette } from '../theme';

/**
 * The water along the bottom, where the AI's words rise: the editor's dot
 * grid comes alive and lights up only in an oval around the words. It
 * rises while `open` and settles back into the plain grid when not. Place
 * it along the bottom of the window (full width, 56% of the window's
 * height, so it reaches past a sentence of a few lines); `gridLeft` and `gridTop` say where the editor's dot
 * grid starts on screen, so the water's dots fall on it. `within` draws it
 * in an element instead of the window (a picture of the app on a page):
 * the water rises from that element's bottom and `gridLeft`, `gridTop`
 * count from its corner.
 */
export function DotWater({
  open = true,
  gridLeft = 0,
  gridTop = 48,
  within,
  className,
}: {
  open?: boolean;
  gridLeft?: number;
  gridTop?: number;
  within?: RefObject<HTMLElement | null>;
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
      const screen = within?.current?.getBoundingClientRect() ?? {
        left: 0,
        top: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      };
      drawWater(
        context,
        {
          width: screen.width,
          height: screen.height,
          left: box.left - screen.left,
          top: box.top - screen.top,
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
