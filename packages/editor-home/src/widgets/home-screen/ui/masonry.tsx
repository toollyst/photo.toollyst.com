'use client';

import { useVirtualizer } from '@tanstack/react-virtual';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';

import { cardHeight, columnWidth, GAP, lanesFor } from '../lib/masonry';

/**
 * Cards in columns, each as tall as its picture's shape (masonry), drawn
 * only while near the screen: @tanstack/react-virtual's lanes put each card
 * in the shortest column. Heights are known from the shapes, so nothing
 * moves once drawn.
 */
export function Masonry<T>({
  items,
  keyOf,
  aspectOf,
  scroller,
  startAt,
  onStarted,
  label,
  children,
}: {
  items: readonly T[];
  keyOf: (item: T) => string;
  /** Width over height. */
  aspectOf: (item: T) => number;
  /** The element that scrolls (Home), once it is there. */
  scroller: HTMLElement | null;
  /** Where the scroller starts once the cards are there (Home again). */
  startAt?: number;
  /** Said once the scroller is where `startAt` puts it. */
  onStarted?: () => void;
  label: string;
  children: (item: T) => ReactNode;
}) {
  const grid = useRef<HTMLUListElement>(null);
  const [box, setBox] = useState({ width: 0, top: 0 });

  // Its width sets the columns; its place in the scroller, where they start.
  useLayoutEffect(() => {
    const element = grid.current;
    const scrolling = scroller;
    if (!element || !scrolling) return;
    const read = () => {
      const own = element.getBoundingClientRect();
      const outer = scrolling.getBoundingClientRect();
      const next = {
        width: Math.round(own.width),
        top: Math.round(own.top - outer.top + scrolling.scrollTop),
      };
      setBox((now) =>
        now.width === next.width && now.top === next.top ? now : next,
      );
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    observer.observe(scrolling);
    if (scrolling.firstElementChild) {
      observer.observe(scrolling.firstElementChild);
    }
    return () => observer.disconnect();
  }, [scroller]);

  const lanes = lanesFor(box.width);
  const column = columnWidth(box.width, lanes);
  const virtualizer = useVirtualizer({
    count: box.width ? items.length : 0,
    getScrollElement: () => scroller,
    estimateSize: (index) => cardHeight(column, aspectOf(items[index])),
    getItemKey: (index) => keyOf(items[index]),
    lanes,
    gap: GAP,
    scrollMargin: box.top,
    overscan: 8,
  });

  // New cards or another width: every card's column and height again.
  const shape = `${lanes}:${column}:${items.map(keyOf).join(',')}`;
  const measured = useRef('');
  useLayoutEffect(() => {
    if (measured.current === shape) return;
    measured.current = shape;
    virtualizer.measure();
  });

  // Back where it was, before the cards paint: the virtualizer follows the
  // scroll (its event comes before the next frame) and draws what is there.
  useLayoutEffect(() => {
    if (startAt === undefined || !scroller || !box.width || !items.length) {
      return;
    }
    scroller.scrollTop = startAt;
    onStarted?.();
  });

  return (
    <ul
      ref={grid}
      aria-label={label}
      className="relative m-0 w-full list-none p-0"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((row) => {
        const item = items[row.index];
        if (!item) return null;
        return (
          <li
            key={row.key}
            className="absolute top-0"
            style={{
              left: row.lane * (column + GAP),
              width: column,
              height: row.size,
              transform: `translateY(${row.start - box.top}px)`,
            }}
          >
            {children(item)}
          </li>
        );
      })}
    </ul>
  );
}
