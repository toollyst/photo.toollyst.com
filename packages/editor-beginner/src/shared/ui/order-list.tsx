'use client';

import { cn, useEscape, useT } from '@photo/editor';
import { GripVerticalIcon } from 'lucide-react';
import {
  type KeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

type Drag = {
  /** The row dragged, and the one it would take the place of. */
  from: number;
  to: number;
  by: number;
  /** How tall it is, with the room between: what the others make way by. */
  tall: number;
};

const GAP = 4;

/** Where the row dragged would go: past the others whose middle its edge is past. */
function placeOf(
  middles: readonly number[],
  from: number,
  middle: number,
  half: number,
): number {
  let to = from;
  while (to > 0 && middle - half < middles[to - 1]) to--;
  while (to < middles.length - 1 && middle + half > middles[to + 1]) to++;
  return to;
}

/**
 * Rows whose order means something, the top one first. Each is taken by its
 * grip and dragged to another place, or moved with ↑ and ↓ on it; the others
 * make way as it goes, and it is moved as it is let go of. Escape puts it back.
 */
export function OrderList({
  label,
  rows,
  centered = false,
  onMove,
}: {
  label: string;
  /** Its grip in the middle of a row, where that is taller than a line and stays so. */
  centered?: boolean;
  /** `name`: what its grip is called by. */
  rows: readonly { name: string; row: ReactNode }[];
  onMove: (from: number, to: number) => void;
}) {
  const t = useT();
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** The grip that has the keyboard after a move by key. */
  const next = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (next.current === null) return;
    const grips = list.current?.querySelectorAll<HTMLElement>(
      ':scope > li > [data-grip]',
    );
    grips?.[next.current]?.focus();
    next.current = null;
  });
  /** Gives up the drag there is. */
  const stop = useRef<(() => void) | null>(null);
  useEscape('drag', () => {
    if (!stop.current) return false;
    stop.current();
    return true;
  });
  const alone = rows.length < 2;

  const press = (event: ReactPointerEvent<HTMLElement>, from: number) => {
    if (event.button !== 0 || alone || !list.current) return;
    event.preventDefault();
    const grip = event.currentTarget;
    grip.focus();
    const { pointerId, clientY } = event;
    const boxes = [...list.current.children].map((each) =>
      each.getBoundingClientRect(),
    );
    const middles = boxes.map(({ top, height }) => top + height / 2);
    const tall = boxes[from].height + GAP;
    let to = from;
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointerId) return;
      const by = moved.clientY - clientY;
      to = placeOf(middles, from, middles[from] + by, boxes[from].height / 2);
      setDrag({ from, to, by, tall });
    };
    const over = (done: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      stop.current = null;
      setDrag(null);
      if (!done || to === from) return;
      next.current = to;
      onMove(from, to);
    };
    const up = (event: PointerEvent) =>
      event.pointerId === pointerId && over(true);
    const cancel = (event: PointerEvent) =>
      event.pointerId === pointerId && over(false);
    stop.current = () => over(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  const onKeyDown = (event: KeyboardEvent, from: number) => {
    const way = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!way || drag) return;
    event.preventDefault();
    event.stopPropagation();
    const to = from + way;
    if (to < 0 || to >= rows.length) return;
    next.current = to;
    onMove(from, to);
  };

  const shiftOf = (index: number) => {
    if (!drag) return 0;
    if (index === drag.from) return drag.by;
    if (index > drag.from && index <= drag.to) return -drag.tall;
    if (index < drag.from && index >= drag.to) return drag.tall;
    return 0;
  };

  return (
    <ul
      ref={list}
      aria-label={label}
      className="m-0 grid list-none grid-cols-1 gap-1 p-0"
    >
      {rows.map(({ name, row }, index) => {
        const shift = shiftOf(index);
        return (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: a row is its place
            key={index}
            style={shift ? { transform: `translateY(${shift}px)` } : undefined}
            className={cn(
              'relative flex min-w-0 rounded-lg bg-foreground/5',
              centered ? 'items-center' : 'items-start',
              drag &&
                (drag.from === index
                  ? 'z-10 bg-accent shadow-float'
                  : 'transition-transform duration-150 motion-reduce:transition-none'),
            )}
          >
            <button
              type="button"
              data-grip
              disabled={alone}
              aria-label={t('Move {name}', { name })}
              title={alone ? undefined : t('Drag to move, or ↑ and ↓')}
              onPointerDown={(event) => press(event, index)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className="flex h-9 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing disabled:invisible pointer-coarse:h-11 pointer-coarse:w-11"
            >
              <GripVerticalIcon className="size-3.5" />
            </button>
            <div className="min-w-0 flex-1">{row}</div>
          </li>
        );
      })}
    </ul>
  );
}
