'use client';

import { cn, useEscape } from '@photo/editor';
import type { Size } from '@photo/engine';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
import { ChevronDownIcon } from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  LOOK_GAP,
  type LookSection,
  lookColumns,
  lookMove,
  lookPlaces,
  lookRows,
  placeOf,
} from '../../lib/look-rows';

export type LookItem = {
  id: string;
  /** Said under its picture, whole. */
  name: string;
  /** Whether it is on the photo now. */
  on: boolean;
};

/** A heading, and the room under a picture for one line of its name. */
const HEAD = 40;
const NAME = 20;
/** The line round the picture of the one that is on. */
const EDGE = 2;
/** A mouse between two cells this long has left them, not crossed over. */
const LEFT_MS = 150;

/** The buttons of a cell or a heading (its star, its ⋯). */
const ACTIONS = '[data-actions]';

const inside = (box: HTMLElement | null, target: EventTarget | null) =>
  !!box && target instanceof Element && box.contains(target);

/** Its width sets the columns; its place in what scrolls, where its rows start. */
function useGridBox(grid: { current: HTMLElement | null }) {
  const [box, setBox] = useState({ width: 0, top: 0 });
  useLayoutEffect(() => {
    const element = grid.current;
    const scroller = element?.closest<HTMLElement>('[data-bar]');
    if (!element || !scroller) return;
    const read = () => {
      const own = element.getBoundingClientRect();
      const outer = scroller.getBoundingClientRect();
      const width = Math.floor(own.width);
      const top = Math.round(own.top - outer.top + scroller.scrollTop);
      setBox((now) =>
        now.width === width && now.top === top ? now : { width, top },
      );
    };
    read();
    const observer = new ResizeObserver(read);
    // What stands over it moves it as it grows.
    for (const each of [
      element,
      scroller,
      ...(element.parentElement?.children ?? []),
    ]) {
      observer.observe(each);
    }
    return () => observer.disconnect();
  }, [grid]);
  return box;
}

/**
 * Things to pick by their pictures, in sections that fold: only the rows on
 * the screen are there, however many there are. The mouse over one, or the
 * arrow keys on it, looks at it (`onLook`); a press or Enter picks it. A
 * finger only presses, and what is scrolled under a mouse that stands still
 * is not looked at. F2 goes into a cell's own buttons, Escape out of them.
 */
export function LookGrid<T extends LookItem>({
  label,
  sections,
  startAt,
  under,
  onCell,
  picture,
  actions,
  headActions,
  onLook,
  onPress,
  onFold,
}: {
  label: string;
  sections: readonly LookSection<T>[];
  /** Where the focus is as it opens (`placeOf`). */
  startAt: string;
  /** What stays on top of the rows, in px: what is scrolled to is under it. */
  under: number;
  /** Told how large a cell's picture is, in px. */
  onCell?: (size: Size) => void;
  /** An item's picture, filling the cell's. */
  picture: (item: T) => ReactNode;
  /** Its own buttons, over its picture. */
  actions?: (item: T) => ReactNode;
  headActions?: (section: LookSection<T>) => ReactNode;
  onLook: (item: T | null) => void;
  onPress: (item: T) => void;
  onFold: (section: LookSection<T>, open: boolean) => void;
}) {
  const names = useId();
  const grid = useRef<HTMLDivElement>(null);
  const box = useGridBox(grid);
  const columns = lookColumns(box.width);
  const cell = Math.floor((box.width - LOOK_GAP * (columns - 1)) / columns);
  const [width, height] = [cell - 2 * EDGE, (cell * 3) / 4 - 2 * EDGE];
  useEffect(() => {
    if (width > 0) onCell?.({ width, height });
  }, [width, height, onCell]);
  const rows = lookRows(sections, columns);
  const places = lookPlaces(rows);

  const [active, setActive] = useState(startAt);
  /** Where the active one was: what comes in its place when it goes. */
  const [was, setWas] = useState({ row: 0, column: 0 });
  let row = places.findIndex((each) => each.includes(active));
  let at = active;
  if (row < 0 && places.length) {
    row = Math.min(was.row, places.length - 1);
    at = places[row][Math.min(was.column, places[row].length - 1)];
  } else if (row >= 0) {
    const column = places[row].indexOf(active);
    if (was.row !== row || was.column !== column) setWas({ row, column });
  }

  const virtualizer = useVirtualizer({
    count: box.width ? rows.length : 0,
    getScrollElement: () =>
      grid.current?.closest<HTMLElement>('[data-bar]') ?? null,
    estimateSize: (index) =>
      rows[index]?.kind === 'head' ? HEAD : (cell * 3) / 4 + NAME + LOOK_GAP,
    getItemKey: (index) => rows[index]?.id ?? index,
    scrollMargin: box.top,
    scrollPaddingStart: under,
    scrollPaddingEnd: LOOK_GAP,
    overscan: 3,
    // The one the keys are on stays, wherever it is scrolled to.
    rangeExtractor: (range) =>
      [
        ...new Set([
          ...defaultRangeExtractor(range),
          ...(row < 0 ? [] : [row]),
        ]),
      ].sort((a, b) => a - b),
  });

  const elementAt = (place: string) =>
    grid.current?.querySelector<HTMLElement>(
      `[data-place="${CSS.escape(place)}"]`,
    ) ?? null;

  /** The focus goes there once it is drawn; `center`: as the grid opens. */
  const wanted = useRef<{ place: string; center?: true } | null>({
    place: startAt,
    center: true,
  });
  const hadFocus = useRef(false);
  useEffect(() => {
    const to = wanted.current;
    if (!to) {
      // The one with the focus went: what stands in its place has it.
      if (hadFocus.current && document.activeElement === document.body) {
        elementAt(at)?.focus({ preventScroll: true });
      }
      return;
    }
    const element = elementAt(to.place);
    if (!element) return;
    wanted.current = null;
    const index = places.findIndex((each) => each.includes(to.place));
    // The first is there as it opens, with all that stands over it.
    if (!to.center) virtualizer.scrollToIndex(index);
    else if (index > 0) virtualizer.scrollToIndex(index, { align: 'center' });
    element.focus({ preventScroll: true });
  });

  // A section that comes or goes over the one in use (a first star) leaves
  // it where it is on the screen.
  const stood = useRef({ place: '', rows: '', start: 0 });
  useLayoutEffect(() => {
    const ids = rows.map(({ id }) => id).join('\n');
    const start = virtualizer.measurementsCache[row]?.start ?? 0;
    const before = stood.current;
    stood.current = { place: box.width ? at : '', rows: ids, start };
    const { scrollElement } = virtualizer;
    if (!scrollElement || before.place !== at || before.rows === ids) return;
    scrollElement.scrollTop += start - before.start;
  });

  const itemOf = (place: string): T | null => {
    for (const { id, items } of sections) {
      const item = items.find((each) => placeOf(id, each.id) === place);
      if (item) return item;
    }
    return null;
  };

  const goTo = (place: string) => {
    wanted.current = { place };
    setActive(place);
    onLook(itemOf(place));
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    const { target } = event;
    if (!inside(grid.current, target) || !(target instanceof HTMLElement))
      return;
    const own = target.closest(ACTIONS);
    if (own) {
      // Among a cell's buttons.
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const all = [...own.querySelectorAll('button')];
      all[all.indexOf(target as HTMLButtonElement) + step]?.focus();
      return;
    }
    if (event.key === 'F2') {
      event.preventDefault();
      elementAt(at)
        ?.closest('[role="gridcell"]')
        ?.querySelector<HTMLElement>(`${ACTIONS} button`)
        ?.focus();
      return;
    }
    const item = itemOf(at);
    if (item && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      onPress(item);
      return;
    }
    if (event.shiftKey || event.altKey) return;
    const seen = virtualizer.scrollRect?.height ?? 0;
    const to = lookMove(places, at, {
      key: event.key,
      all: event.metaKey || event.ctrlKey,
      page: Math.max(1, Math.floor((seen - under) / (cell * 0.75 + NAME))),
    });
    if (!to) return;
    event.preventDefault();
    if (to !== at) goTo(to);
  };

  // Out of a cell's buttons, before the grid itself closes.
  useEscape('form', () => {
    const focused = document.activeElement;
    if (!inside(grid.current, focused) || !focused?.closest(ACTIONS)) {
      return false;
    }
    elementAt(at)?.focus({ preventScroll: true });
    return true;
  });

  /** Where the mouse last was: only its own moves look at something. */
  const mouse = useRef({ x: Number.NaN, y: Number.NaN });
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);
  const onPointerMove = (event: ReactPointerEvent) => {
    const { target, screenX: x, screenY: y } = event;
    if (event.pointerType === 'touch' || !inside(grid.current, target)) return;
    if (mouse.current.x === x && mouse.current.y === y) return;
    mouse.current = { x, y };
    clearTimeout(leaving.current);
    const place = (target as Element)
      .closest('[role="gridcell"]')
      ?.getAttribute('data-place');
    const item = place ? itemOf(place) : null;
    if (item) onLook(item);
    // Crossed over on the way to the next, the last stays.
    else leaving.current = setTimeout(() => onLook(null), LEFT_MS);
  };
  const onLeave = () => {
    clearTimeout(leaving.current);
    onLook(null);
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a grid of pictures the keys move in, not a table
    <div
      ref={grid}
      role="grid"
      aria-label={label}
      aria-rowcount={rows.length}
      aria-colcount={columns}
      onKeyDown={onKeyDown}
      onPointerMove={onPointerMove}
      onPointerLeave={onLeave}
      onFocus={() => {
        hadFocus.current = true;
      }}
      onBlur={(event) => {
        if (inside(grid.current, event.relatedTarget)) return;
        // It went with what had it: `hadFocus` brings it back.
        hadFocus.current = !event.relatedTarget;
        onLook(null);
      }}
      className="relative w-full"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map(({ index, key, start }) => {
        const each = rows[index];
        if (!each) return null;
        return (
          // biome-ignore lint/a11y/useSemanticElements: see the grid
          // biome-ignore lint/a11y/useFocusableInteractive: its cells take the focus
          <div
            key={key}
            ref={virtualizer.measureElement}
            role="row"
            data-index={index}
            aria-rowindex={index + 1}
            className="absolute top-0 left-0 grid w-full pb-2"
            style={{
              gap: LOOK_GAP,
              gridTemplateColumns:
                each.kind === 'head' ? '1fr' : `repeat(${columns}, ${cell}px)`,
              transform: `translateY(${start - box.top}px)`,
            }}
          >
            {each.kind === 'head' ? (
              <Head
                section={each.section}
                columns={columns}
                active={each.id === at}
                onFold={onFold}
                onFocus={() => setActive(each.id)}
              >
                {headActions?.(each.section)}
              </Head>
            ) : (
              each.items.map((item, column) => {
                const place = placeOf(each.section.id, item.id);
                // An id has no spaces: a folder's name can.
                const nameId = `${names}-${encodeURIComponent(place)}`;
                return (
                  // biome-ignore lint/a11y/useSemanticElements: see the grid
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the grid hears the keys
                  <div
                    key={place}
                    role="gridcell"
                    data-place={place}
                    data-look-item={item.id}
                    aria-colindex={column + 1}
                    aria-selected={item.on}
                    aria-labelledby={nameId}
                    tabIndex={place === at ? 0 : -1}
                    onFocus={() => setActive(place)}
                    onClick={(event) => {
                      const { target } = event;
                      if (!inside(grid.current, target)) return;
                      if ((target as Element).closest(ACTIONS)) return;
                      onPress(item);
                    }}
                    className="group/look relative flex min-w-0 cursor-pointer flex-col gap-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="relative block aspect-4/3 w-full overflow-hidden rounded-lg border-2 border-transparent bg-clip-padding group-aria-selected/look:border-brand">
                      {picture(item)}
                    </span>
                    <span
                      id={nameId}
                      className="px-0.5 text-center text-xs leading-4 [overflow-wrap:anywhere] group-aria-selected/look:text-brand"
                    >
                      {item.name}
                    </span>
                    {actions ? (
                      <span
                        data-actions
                        className="absolute inset-x-0 top-0 flex justify-between"
                      >
                        {actions(item)}
                      </span>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A section's heading: pressed, it folds or opens. */
function Head<T>({
  section,
  columns,
  active,
  onFold,
  onFocus,
  children,
}: {
  section: LookSection<T>;
  columns: number;
  active: boolean;
  onFold: (section: LookSection<T>, open: boolean) => void;
  onFocus: () => void;
  children?: ReactNode;
}) {
  const { id, name, open, items } = section;
  return (
    // biome-ignore lint/a11y/useSemanticElements: see the grid
    // biome-ignore lint/a11y/useFocusableInteractive: its button takes the focus
    <div
      role="gridcell"
      aria-colspan={columns}
      className="flex min-w-0 items-center gap-1"
    >
      <button
        type="button"
        data-place={id}
        aria-expanded={open}
        tabIndex={active ? 0 : -1}
        onFocus={onFocus}
        onClick={() => onFold(section, !open)}
        className="flex min-h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg text-left text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/30 pointer-coarse:min-h-11"
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
        <span className="shrink-0 font-normal text-muted-foreground tabular-nums">
          {items.length}
        </span>
        <ChevronDownIcon
          className={cn(
            'ml-auto size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </button>
      {children ? <span data-actions>{children}</span> : null}
    </div>
  );
}
