'use client';

import { type RefObject, useEffect, useRef } from 'react';

import { onSceneTheme } from './theme';

/** One frame to draw: the canvas is cleared and sized to its box. */
export type Frame = {
  context: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  /** The frame's time (performance.now()). */
  now: number;
  /** The canvas's box, CSS px. */
  width: number;
  height: number;
  /** Device px per CSS px. */
  px: number;
};

const REDUCE = '(prefers-reduced-motion: reduce)';

/** Whether the person asked for less motion: then nothing animates. */
export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(REDUCE).matches;

/**
 * Draws into the canvas: every frame while `animate` and the canvas can be
 * seen (on screen, the page visible, motion allowed), else once whenever it
 * renders, changes size or the theme changes its colours. The canvas is kept at the device's pixel ratio
 * (at most `maxPx`), so dots stay sharp and the drawings work in device px.
 */
export function useCanvasFrames(
  ref: RefObject<HTMLCanvasElement | null>,
  draw: (frame: Frame) => void,
  { animate, maxPx = 2 }: { animate: boolean; maxPx?: number },
) {
  const drawRef = useRef(draw);
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    let onScreen = true;
    let reduced = prefersReducedMotion();
    let frame = 0;
    let width = 0;
    let height = 0;
    let px = 1;

    const fit = () => {
      const box = canvas.getBoundingClientRect();
      px = Math.min(window.devicePixelRatio || 1, maxPx);
      width = box.width;
      height = box.height;
      const w = Math.max(1, Math.round(width * px));
      const h = Math.max(1, Math.round(height * px));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    };

    const paint = (now: number) => {
      if (!width || !height) return;
      context.clearRect(0, 0, canvas.width, canvas.height);
      drawRef.current({ context, canvas, now, width, height, px });
    };

    const running = () =>
      animate &&
      !reduced &&
      onScreen &&
      typeof document !== 'undefined' &&
      document.visibilityState !== 'hidden';

    const loop = (now: number) => {
      frame = 0;
      paint(now);
      if (running()) frame = requestAnimationFrame(loop);
    };

    /** Draws once now, and goes on drawing while it should. */
    const start = () => {
      if (frame) return;
      frame = requestAnimationFrame(loop);
    };
    kick.current = start;

    fit();
    start();

    const resize = new ResizeObserver(() => {
      fit();
      start();
    });
    resize.observe(canvas);
    const seen = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      if (onScreen) start();
    });
    seen.observe(canvas);
    const shown = () => {
      if (document.visibilityState !== 'hidden') start();
    };
    document.addEventListener('visibilitychange', shown);
    const motionQuery = window.matchMedia(REDUCE);
    const motionChanged = () => {
      reduced = motionQuery.matches;
      start();
    };
    motionQuery.addEventListener('change', motionChanged);
    // A move to a screen of another pixel ratio.
    const moved = () => {
      fit();
      start();
    };
    window.addEventListener('resize', moved);
    const unwatchTheme = onSceneTheme(start);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      kick.current = () => {};
      resize.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', shown);
      motionQuery.removeEventListener('change', motionChanged);
      window.removeEventListener('resize', moved);
      unwatchTheme();
    };
  }, [ref, animate, maxPx]);

  // A still picture follows what it shows: drawn again on every render.
  useEffect(() => {
    drawRef.current = draw;
    kick.current();
  });
}
