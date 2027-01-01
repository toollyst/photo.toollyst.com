'use client';

import { clipToRect } from '@photo/engine';
import { useEffect, useRef } from 'react';

import { useScreens } from '../model/screens';

/** The photo's corners on the screen, cut by its stage's sides; null with none of it there. */
function seenCorners(): string | null {
  const box = [
    ...document.querySelectorAll<HTMLElement>('[data-stage-now]'),
  ].find((each) => !each.closest('[inert], [data-beside]'));
  const stage = box?.closest('[data-stage]');
  if (!box || !stage) return null;
  const room = stage.getBoundingClientRect();
  const seen = box.getBoundingClientRect();
  const { transform, width, height } = getComputedStyle(box);
  const { a, b, c, d } = new DOMMatrix(transform);
  // Aslant, its edges are blended with what is behind: that is left under the dark.
  const edge = b ? 0.75 : 0;
  const [w, h] = [width, height].map(
    (side) => Number.parseFloat(side) / 2 - edge,
  );
  const [x, y] = [seen.left + seen.width / 2, seen.top + seen.height / 2];
  const corners = clipToRect(
    [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ].map(([dx, dy]) => ({
      x: x + a * dx + c * dy,
      y: y + b * dx + d * dy,
    })),
    room.left,
    room.top,
    room.right,
    room.bottom,
  );
  return corners.length
    ? [...corners, corners[0]].map((at) => `${at.x}px ${at.y}px`).join(', ')
    : null;
}

/**
 * All but the photo dimmed, or black: what is round it changes how its
 * colors look. Nothing is in the way of a press. It follows the photo as
 * it is moved, for as long as it is on.
 */
export function LightsOut() {
  const lights = useScreens((s) => s.lights);
  const cover = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (lights === 'on') return;
    let asked = 0;
    let last = '';
    const follow = () => {
      asked = requestAnimationFrame(follow);
      const corners = seenCorners();
      const now = corners
        ? `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${corners})`
        : 'none';
      if (now !== last && cover.current) cover.current.style.clipPath = now;
      last = now;
    };
    follow();
    return () => cancelAnimationFrame(asked);
  }, [lights]);
  if (lights === 'on') return null;
  return (
    <div
      ref={cover}
      data-lights={lights}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 bg-black data-[lights=dim]:opacity-80"
    />
  );
}
