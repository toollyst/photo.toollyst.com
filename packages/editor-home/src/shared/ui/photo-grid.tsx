'use client';

import {
  memo,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  type PhotoRows,
  photoRows,
  rowOf,
  rowsBetween,
} from '../lib/photo-rows';

/** How far past the screen photos are drawn, so one scrolled to is there. */
const PAST = 700;

/** The space between photos, both ways. */
const GAP = 8;

/** One photo's place; what is in it is drawn again only when it changes. */
const Place = memo(function Place<Item>({
  item,
  index,
  count,
  left,
  top,
  width,
  height,
  draw,
}: {
  item: Item;
  index: number;
  count: number;
  left: number;
  top: number;
  width: number;
  height: number;
  draw: (item: Item) => ReactNode;
}) {
  return (
    <li
      aria-setsize={count}
      aria-posinset={index + 1}
      className="absolute"
      style={{ left, top, width, height }}
    >
      {draw(item)}
    </li>
  );
}) as <Item>(props: {
  item: Item;
  index: number;
  count: number;
  left: number;
  top: number;
  width: number;
  height: number;
  draw: (item: Item) => ReactNode;
}) => ReactNode;

/** What a grid lets whoever drew it ask. */
export type PhotoGridHandle = {
  rows: PhotoRows;
  /** Scrolls until the photo at `index` is whole on the screen, clear of what stays over it. */
  show: (index: number) => void;
};

/**
 * Photos in rows (`photoRows`), drawn only while near the screen: thousands
 * scroll as a few do. Another height keeps the photo at the top of the
 * screen where it is; photos in another order start from the first.
 */
export function PhotoGrid<Item>({
  items,
  keyOf,
  aspectOf,
  height,
  scroller,
  under = 0,
  startAt,
  onStarted,
  handle,
  held,
  label,
  children,
}: {
  items: readonly Item[];
  keyOf: (item: Item) => string;
  /** Width over height. */
  aspectOf: (item: Item) => number;
  /** How high a row is, about. */
  height: number;
  /** The element that scrolls, once it is there. */
  scroller: HTMLElement | null;
  /** How much of the scroller's top something covers that stays there. */
  under?: number;
  /** Where the scroller starts once the photos are there (Home again). */
  startAt?: number;
  onStarted?: () => void;
  handle?: RefObject<PhotoGridHandle | null>;
  /** The photo drawn wherever it is: the one the keys are on. */
  held?: number;
  label: string;
  /** Draws a photo; the same function draws what hasn't changed no more. */
  children: (item: Item) => ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [box, setBox] = useState({ width: 0, top: 0 });

  // Its width makes the rows; its place in the scroller, which are on the screen.
  useLayoutEffect(() => {
    const element = list.current;
    if (!element || !scroller) return;
    const read = () => {
      const own = element.getBoundingClientRect();
      const outer = scroller.getBoundingClientRect();
      // As laid out, whatever a dialog coming in does to its size.
      const scale = own.width / element.offsetWidth || 1;
      const next = {
        width: element.offsetWidth,
        top: Math.round((own.top - outer.top) / scale + scroller.scrollTop),
      };
      setBox((now) =>
        now.width === next.width && now.top === next.top ? now : next,
      );
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    observer.observe(scroller);
    if (scroller.firstElementChild)
      observer.observe(scroller.firstElementChild);
    return () => observer.disconnect();
  }, [scroller]);

  const rows = useMemo(
    () =>
      photoRows(items.map(aspectOf), { width: box.width, height, gap: GAP }),
    [items, aspectOf, box.width, height],
  );

  // The rows near the screen, followed as it scrolls.
  const [[first, end], setSeen] = useState<[number, number]>([0, 0]);
  const look = useRef(() => {});
  useLayoutEffect(() => {
    look.current = () => {
      if (!scroller) return;
      const from = scroller.scrollTop - box.top;
      const next = rowsBetween(
        rows,
        from - PAST,
        from + scroller.clientHeight + PAST,
      );
      setSeen((now) => (now[0] === next[0] && now[1] === next[1] ? now : next));
    };
  });

  // Another size of rows, or a wider window: the photo at the top stays there.
  const laid = useRef({ rows, items, top: box.top });
  // Which, and how far into it: the same one through every size until the person scrolls.
  const pin = useRef<{ index: number; into: number; at: number } | null>(null);
  useLayoutEffect(() => {
    const before = laid.current;
    laid.current = { rows, items, top: box.top };
    if (scroller && before.rows !== rows && before.rows.heights.length) {
      const over = scroller.scrollTop + under - before.top;
      if (before.items !== items) {
        // Other photos, or in another order: from the first, unless one only came or went.
        const same = keyOf(before.items[0]) === (items[0] && keyOf(items[0]));
        if (!same && over > 0) scroller.scrollTop = box.top - under;
      } else if (over > 0 && before.top === box.top) {
        if (pin.current?.at !== scroller.scrollTop) {
          const row = rowsBetween(before.rows, over, over)[0];
          pin.current = {
            index: before.rows.starts[row],
            into: (over - before.rows.tops[row]) / before.rows.heights[row],
            at: 0,
          };
        }
        const { index, into } = pin.current ?? { index: 0, into: 0 };
        const now = rowOf(rows, index);
        scroller.scrollTop =
          box.top - under + rows.tops[now] + into * rows.heights[now];
        if (pin.current) pin.current.at = scroller.scrollTop;
      }
    }
    look.current();
  }, [rows, items, box.top, scroller, under, keyOf]);

  useEffect(() => {
    if (!scroller) return;
    const onScroll = () => look.current();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, [scroller]);

  // Back where it was, before the photos paint.
  useLayoutEffect(() => {
    if (startAt === undefined || !scroller || !rows.heights.length) return;
    scroller.scrollTop = startAt;
    look.current();
    onStarted?.();
  });

  useLayoutEffect(() => {
    if (!handle) return;
    handle.current = {
      rows,
      show(index) {
        if (!scroller || !(index in rows.lefts)) return;
        const row = rowOf(rows, index);
        const top = box.top + rows.tops[row] - under - GAP;
        const bottom = box.top + rows.tops[row] + rows.heights[row] + GAP;
        if (top < scroller.scrollTop) scroller.scrollTop = top;
        else if (bottom > scroller.scrollTop + scroller.clientHeight) {
          scroller.scrollTop = bottom - scroller.clientHeight;
        }
        look.current();
      },
    };
  });

  const drawn: ReactNode[] = [];
  const place = (row: number, index: number) => {
    const item = items[index];
    drawn.push(
      <Place
        key={keyOf(item)}
        item={item}
        index={index}
        count={items.length}
        left={rows.lefts[index]}
        top={rows.tops[row]}
        width={rows.widths[index]}
        height={rows.heights[row]}
        draw={children}
      />,
    );
  };
  const last = Math.min(end, rows.heights.length);
  const heldRow =
    held !== undefined && held in rows.lefts ? rowOf(rows, held) : null;
  // In the photos' order, whichever is drawn, as a reader goes through them.
  if (heldRow !== null && heldRow < first) place(heldRow, held as number);
  for (let row = first; row < last; row++) {
    for (let i = rows.starts[row]; i < rows.starts[row + 1]; i++) place(row, i);
  }
  if (heldRow !== null && heldRow >= last && last > first) {
    place(heldRow, held as number);
  }

  return (
    <ul
      ref={list}
      aria-label={label}
      className="relative m-0 w-full list-none p-0"
      style={{ height: rows.tops.at(-1) }}
    >
      {drawn}
    </ul>
  );
}
