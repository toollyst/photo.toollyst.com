import { type PointerEvent, useRef, useState } from 'react';

/** A line of a list being dragged to another place of it. */
type Dragged = { from: number; to: number; by: number };

/**
 * Lines of one height dragged by a handle to another place among them:
 * where each stands meanwhile (`shift`, px), and `onMove` once it is let go.
 */
export function useSorting(
  count: number,
  onMove: (from: number, to: number) => void,
) {
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const start = useRef<{ y: number; height: number } | null>(null);
  const handle = (index: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button) return;
      const line = event.currentTarget.closest('li');
      if (!line) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const { height } = line.getBoundingClientRect();
      start.current = { y: event.clientY, height };
      setDragged({ from: index, to: index, by: 0 });
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const from = start.current;
      if (!from) return;
      const by = event.clientY - from.y;
      const to = Math.max(
        0,
        Math.min(count - 1, index + Math.round(by / from.height)),
      );
      setDragged({ from: index, to, by });
    },
    onPointerUp: () => {
      start.current = null;
      setDragged(null);
      if (dragged && dragged.to !== dragged.from) {
        onMove(dragged.from, dragged.to);
      }
    },
    onPointerCancel: () => {
      start.current = null;
      setDragged(null);
    },
  });
  /** How far a line stands from its place, and whether it is the one in hand. */
  const shift = (index: number) => {
    if (!dragged || !start.current) return { by: 0, isHeld: false };
    const { from, to, by } = dragged;
    if (index === from) return { by, isHeld: true };
    const { height } = start.current;
    if (from < index && index <= to) return { by: -height, isHeld: false };
    if (to <= index && index < from) return { by: height, isHeld: false };
    return { by: 0, isHeld: false };
  };
  return { handle, shift, isDragging: dragged !== null };
}
